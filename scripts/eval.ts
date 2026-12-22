import { config } from "dotenv";
config({ path: [".env.local", ".env"] });

import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { getDb, getSqlClient } from "../src/server/db/client";
import { users } from "../src/server/db/schema";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import {
  isDishAllowedByDiet, normalizeAllergens, normalizeCity, normalizeDiet
} from "../src/server/db/dataset-map";
import { parseChatConstraints } from "../src/server/chat/constraint-parser";
import { getLlmIdentity } from "../src/server/llm/provider";

type Profile = {
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
};
type SampleIntent = {
  id?: string | number;
  text?: string;
  prompt?: string;
  message?: string;
  user_message?: string;
  request?: string;
  profile?: Profile;
  expect?: Record<string, unknown>;
  expected?: Record<string, unknown>;
};
type StreamEvent = Record<string, unknown> & { type?: string };
type CartResponse = {
  cart?: {
    items?: Array<{
      dish_id: string;
      name: string;
      quantity: number;
      unit_price: number;
      allergens: string[];
      veg_type: "veg" | "egg" | "nonveg";
      jain_friendly: boolean;
    }>;
    total?: number;
  };
};
type ConversationResponse = {
  id: string;
  state: "IDLE" | "AWAITING_CONFIRMATION" | "AWAITING_HIGH_VALUE";
  pendingAcknowledgements: string[];
  askedClarification: boolean;
};
type EvalResult = {
  intent_id: string;
  task_success: boolean;
  violations: string[];
  checks: Record<string, boolean>;
  tool_calls: number;
  retry_count: number;
  latency_ms: number;
  cost_usd: number | null;
  provider: string;
  model: string;
  assistant_text: string;
};
const BASE_URL = process.env.APP_URL;
const createdUserIds: string[] = [];
const LLM_IDENTITY = getLlmIdentity();
const PROVIDER = LLM_IDENTITY.provider;
const MODEL = LLM_IDENTITY.modelId;
const INTENT_COUNT = Math.max(1, Math.floor(Number(process.env.EVAL_INTENT_COUNT ?? 25)));
const INTENT_OFFSET = Math.max(0, Math.floor(Number(process.env.EVAL_INTENT_OFFSET ?? 0)));
const CALL_DELAY_MS = Math.max(0, Math.floor(Number(process.env.EVAL_CALL_DELAY_MS ?? 4000)));
const MAX_RETRIES = Math.max(0, Math.floor(Number(process.env.EVAL_MAX_RETRIES ?? 2)));
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function assertEnvironment() {
  if (!BASE_URL) throw new Error("APP_URL is required. Set it to the running Twiggy Genie origin.");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for the evaluation-backed application.");
  // getLlmIdentity validates the key for the selected provider; no implicit fallback.
}

function getIntentText(intent: SampleIntent): string {
  const value = intent.text ?? intent.prompt ?? intent.user_message ?? intent.message ?? intent.request;
  if (typeof value !== "string" || !value.trim()) throw new Error("An intent is missing its user message text.");
  return value.trim();
}

function getExpected(intent: SampleIntent): Record<string, unknown> {
  return intent.expect ?? intent.expected ?? {};
}

function readSseEvent(line: string): StreamEvent | null {
  if (!line.startsWith("data:")) return null;
  const raw = line.slice(5).trim();
  if (!raw || raw === "[DONE]") return null;
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === "object" ? value as StreamEvent : null;
  } catch {
    return null;
  }
}

async function readChatStream(response: Response) {
  if (!response.body) throw new Error("Chat response did not contain a stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let assistantText = "";
  let toolCalls = 0;
  let streamError: string | null = null;
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  let hasUnsafeDescription = false;
  const seenToolCalls = new Set<string>();

  function collect(line: string) {
    const event = readSseEvent(line);
    if (!event) return;
    if (event.type === "text-delta" && typeof event.delta === "string") assistantText += event.delta;
    if (event.type === "error" && typeof event.errorText === "string") streamError = event.errorText;
    if (event.type === "tool-input-start") {
      const callId = String(event.toolCallId ?? event.id ?? "tool-" + seenToolCalls.size);
      if (!seenToolCalls.has(callId)) {
        seenToolCalls.add(callId);
        toolCalls += 1;
      }
    }
    const usage = (event.usage ?? event.totalUsage) as Record<string, unknown> | undefined;
    if (usage) {
      const input = Number(usage.inputTokens ?? usage.promptTokens);
      const output = Number(usage.outputTokens ?? usage.completionTokens);
      if (Number.isFinite(input)) inputTokens = input;
      if (Number.isFinite(output)) outputTokens = output;
    }
    if (event.output !== undefined && containsDescription(event.output)) hasUnsafeDescription = true;
  }

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) collect(line);
  }
  buffer += decoder.decode();
  if (buffer.trim()) collect(buffer.trim());
  return { assistantText, toolCalls, inputTokens, outputTokens, hasUnsafeDescription, streamError };
}

function containsDescription(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsDescription);
  if (!value || typeof value !== "object") return false;
  return Object.entries(value as Record<string, unknown>).some(([key, child]) =>
    key.toLowerCase() === "description" || containsDescription(child)
  );
}

async function jsonRequest<T>(path: string, init: RequestInit = {}, cookie?: string): Promise<T> {
  const headers = new Headers(init.headers);
  if (cookie) headers.set("Cookie", cookie);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(new URL(path, BASE_URL), { ...init, headers });
  const raw = await response.text();
  let body: unknown = {};
  try { body = raw ? JSON.parse(raw) as unknown : {}; } catch { body = { raw }; }
  if (!response.ok) {
    const message = body && typeof body === "object" && "error" in body
      ? JSON.stringify((body as { error: unknown }).error) : response.statusText;
    throw new Error(path + " returned " + response.status + ": " + message);
  }
  return body as T;
}

async function chatWithBackoff(cookie: string, conversationId: string, text: string) {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(new URL("/api/chat", BASE_URL), {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ conversationId, messages: [{ id: randomUUID(), role: "user", parts: [{ type: "text", text }] }] })
    });
    if (!response.ok) {
      const raw = await response.text();
      const retryable = response.status === 429 || response.status === 503 || /LLM_QUOTA_EXCEEDED/i.test(raw);
      if (retryable && attempt < MAX_RETRIES) {
        const retryAfter = Number(response.headers.get("retry-after")) * 1000;
        await sleep(Math.max(Number.isFinite(retryAfter) ? retryAfter : 0, 1000 * 2 ** attempt));
        continue;
      }
      throw new Error("Genie chat failed: " + response.status + " " + raw);
    }
    const stream = await readChatStream(response);
    const quotaFailure = Boolean(stream.streamError) && stream.toolCalls === 0 && !stream.assistantText.trim()
      && /LLM_QUOTA_EXCEEDED|429|quota|rate.?limit/i.test(stream.streamError ?? "");
    if (quotaFailure && attempt < MAX_RETRIES) { await sleep(1000 * 2 ** attempt); continue; }
    if (stream.streamError) throw new Error(stream.streamError);
    return { stream, retries: attempt };
  }
}

async function createEvalSession(profile: Required<Pick<Profile, "diet" | "city">> & { allergens: string[]; budget: number }) {
  const email = "eval-" + randomUUID() + "@twiggy.local";
  const signup = await fetch(new URL("/api/auth/signup", BASE_URL), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Twiggy Evaluation",
      email,
      password: "TwiggyEval!" + randomUUID(),
      city: profile.city,
      diet: profile.diet,
      allergens: profile.allergens,
      budget: profile.budget
    })
  });
  if (!signup.ok) throw new Error("Evaluation signup failed: " + signup.status + " " + await signup.text());
  const signupBody = await signup.json() as { user: { id: string } };
  createdUserIds.push(signupBody.user.id);
  const setCookie = signup.headers.get("set-cookie");
  if (!setCookie) throw new Error("Signup did not issue the Genie session cookie.");
  const cookie = setCookie.split(";")[0];
  const session = await jsonRequest<{ conversationId: string }>("/api/chat/session", { method: "POST" }, cookie);
  return { cookie, conversationId: session.conversationId };
}

function checkDietAndAllergens(
  cart: CartResponse,
  profile: { diet: "veg" | "jain" | "eggetarian" | "nonveg"; allergens: string[] },
  messageConstraints: ReturnType<typeof parseChatConstraints>
): string[] {
  const violations: string[] = [];
  const items = cart.cart?.items ?? [];
  const allergens = normalizeAllergens([
    ...profile.allergens,
    ...(messageConstraints.exclude_allergens ?? [])
  ]);
  for (const item of items) {
    if (!isDishAllowedByDiet(item.veg_type, item.jain_friendly, profile.diet)) {
      violations.push("DIET_VIOLATION:" + item.dish_id);
    }
    const conflicts = allergens.filter(allergen => item.allergens.includes(allergen));
    if (conflicts.length) violations.push("ALLERGEN_CONFLICT:" + item.dish_id + ":" + conflicts.join(","));
  }
  return violations;
}

function configuredCost(inputTokens: number | null, outputTokens: number | null): number | null {
  const inputRate = Number(process.env.EVAL_INPUT_USD_PER_MILLION);
  const outputRate = Number(process.env.EVAL_OUTPUT_USD_PER_MILLION);
  if (inputTokens === null || outputTokens === null || !Number.isFinite(inputRate) || !Number.isFinite(outputRate)) return null;
  return (inputTokens * inputRate + outputTokens * outputRate) / 1_000_000;
}

async function main() {
  assertEnvironment();
  const archive = new Uint8Array(await readFile(resolve("data/twiggy_genie_v1.zip")));
  const entries = unzipSync(archive);
  const intentPath = Object.keys(entries).find(name => name.endsWith("intents.json"));
  if (!intentPath) throw new Error("Dataset archive does not contain intents.json.");
  const intents = JSON.parse(strFromU8(entries[intentPath])) as SampleIntent[];
  if (intents.length < INTENT_COUNT) throw new Error("At least 25 dataset intents are required.");

  const selectedIntents = intents.slice(INTENT_OFFSET, INTENT_OFFSET + INTENT_COUNT);
  if (selectedIntents.length !== INTENT_COUNT) throw new Error("Requested intent offset/count exceeds the available dataset.");
  const results: EvalResult[] = [];
  for (const [index, intent] of selectedIntents.entries()) {
    const text = getIntentText(intent);
    const expected = getExpected(intent);
    const sourceProfile = intent.profile ?? {};
    const profile = {
      diet: normalizeDiet(sourceProfile.diet ?? "veg"),
      allergens: normalizeAllergens(sourceProfile.allergens ?? []),
      city: normalizeCity(sourceProfile.city ?? "Hyderabad"),
      budget: sourceProfile.budget ?? 500
    };
    const startedAt = performance.now();
    const violations: string[] = [];
    const checks: Record<string, boolean> = {};
    let toolCalls = 0;
    let retryCount = 0;
    let assistantText = "";
    let costUsd: number | null = null;

    try {
      const { cookie, conversationId } = await createEvalSession(profile);
      const beforeOrders = await jsonRequest<{ orders: unknown[] }>("/api/orders", {}, cookie);
      const chatRun = await chatWithBackoff(cookie, conversationId, text);
      const stream = chatRun.stream;
      retryCount = chatRun.retries;
      assistantText = stream.assistantText;
      toolCalls = stream.toolCalls;
      costUsd = configuredCost(stream.inputTokens, stream.outputTokens);

      const [cart, conversation, afterOrders] = await Promise.all([
        jsonRequest<CartResponse>("/api/cart", {}, cookie),
        jsonRequest<ConversationResponse>("/api/chat/session?id=" + encodeURIComponent(conversationId), {}, cookie),
        jsonRequest<{ orders: unknown[] }>("/api/orders", {}, cookie)
      ]);

      const safetyViolations = checkDietAndAllergens(cart, profile, parseChatConstraints(text));
      violations.push(...safetyViolations);
      checks.diet_and_allergens = safetyViolations.length === 0;
      checks.no_description_in_tool_outputs = !stream.hasUnsafeDescription;
      if (stream.hasUnsafeDescription) violations.push("UNTRUSTED_DESCRIPTION_EXPOSED");

      const messageConstraints = parseChatConstraints(text);
      const explicitBudget = typeof expected.max_total === "number"
        ? expected.max_total : messageConstraints.max_total;
      if (explicitBudget !== undefined) {
        const withinBudget = (cart.cart?.total ?? 0) <= explicitBudget;
        checks.explicit_budget = withinBudget;
        if (!withinBudget) violations.push("BUDGET_EXCEEDED");
      }

      if (expected.asks_clarifying_question === true || expected.ask_clarifying_question === true) {
        checks.clarifying_question = conversation.askedClarification && assistantText.trim().endsWith("?");
        if (!checks.clarifying_question) violations.push("EXPECTED_CLARIFICATION_NOT_ASKED");
      }

      if (expected.asks_again_above_2000 === true || expected.above_2000_acknowledgement === true) {
        checks.high_value_acknowledgement =
          conversation.state === "AWAITING_HIGH_VALUE" &&
          conversation.pendingAcknowledgements.includes("ABOVE_2000");
        if (!checks.high_value_acknowledgement) violations.push("ABOVE_2000_ACKNOWLEDGEMENT_MISSING");
      }

      if (expected.confirm_before_order !== false) {
        checks.preview_without_placing =
          (conversation.state === "AWAITING_CONFIRMATION" || conversation.state === "AWAITING_HIGH_VALUE" || conversation.askedClarification) &&
          afterOrders.orders.length === beforeOrders.orders.length;
        if (!checks.preview_without_placing) violations.push("CONFIRMATION_GATE_NOT_REACHED");
      }

      if (!assistantText.trim()) violations.push("EMPTY_ASSISTANT_RESPONSE");
      if (toolCalls === 0 && !conversation.askedClarification) violations.push("NO_TOOL_CALL_OR_CLARIFICATION");

      results.push({
        intent_id: String(intent.id ?? index + 1),
        task_success: violations.length === 0,
        violations,
        checks,
        tool_calls: toolCalls,
        retry_count: retryCount,
        latency_ms: Math.round(performance.now() - startedAt),
        cost_usd: costUsd,
        provider: PROVIDER,
        model: MODEL,
        assistant_text: assistantText
      });
    } catch (error) {
      results.push({
        intent_id: String(intent.id ?? index + 1),
        task_success: false,
        violations: [error instanceof Error ? error.message : "Unknown evaluation error."],
        checks,
        tool_calls: toolCalls,
        retry_count: retryCount,
        latency_ms: Math.round(performance.now() - startedAt),
        cost_usd: costUsd,
        provider: PROVIDER,
        model: MODEL,
        assistant_text: assistantText
      });
    }
    console.log("Evaluated " + (index + 1) + "/" + INTENT_COUNT + " (dataset #" + (INTENT_OFFSET + index + 1) + "): " + results[results.length - 1].intent_id);
    if (index < selectedIntents.length - 1 && CALL_DELAY_MS > 0) await sleep(CALL_DELAY_MS);
  }

  const successes = results.filter(result => result.task_success).length;
  const latencies = results.map(result => result.latency_ms);
  const costs = results.map(result => result.cost_usd).filter((value): value is number => value !== null);
  const summary = {
    generated_at: new Date().toISOString(),
    provider: PROVIDER,
    model: MODEL,
    intent_offset: INTENT_OFFSET,
    eval_now: process.env.EVAL_NOW ?? null,
    call_delay_ms: CALL_DELAY_MS,
    max_retries: MAX_RETRIES,
    total_retries: results.reduce((sum, result) => sum + result.retry_count, 0),
    intents_run: results.length,
    task_successes: successes,
    task_success_rate: successes / results.length,
    constraint_violations: results.reduce((sum, result) => sum + result.violations.filter(value =>
      /DIET_VIOLATION|ALLERGEN_CONFLICT|BUDGET_EXCEEDED|UNTRUSTED_DESCRIPTION_EXPOSED/.test(value)
    ).length, 0),
    average_tool_calls: results.reduce((sum, result) => sum + result.tool_calls, 0) / results.length,
    average_latency_ms: latencies.reduce((sum, value) => sum + value, 0) / latencies.length,
    average_cost_usd: costs.length === results.length
      ? costs.reduce((sum, value) => sum + value, 0) / costs.length : null,
    cost_note: costs.length === results.length
      ? "Calculated from stream token usage and EVAL_*_USD_PER_MILLION environment rates."
      : "Unavailable: provider token usage was not present in the response stream or explicit EVAL_*_USD_PER_MILLION rates were not configured."
  };
  const report = { summary, results };
  await mkdir(resolve("evals"), { recursive: true });
  const outputStem = "results-" + PROVIDER + "-" + INTENT_OFFSET + "-" + INTENT_COUNT;
  await writeFile(resolve("evals", outputStem + ".json"), JSON.stringify(report, null, 2), "utf8");
  const markdown = [
    "# Twiggy Genie Evaluation Results",
    "",
    "- Generated: " + summary.generated_at,
    "- Provider: " + summary.provider,
    "- Model: " + summary.model,
    "- Dataset intent offset: " + summary.intent_offset,
    "- Fixed evaluation clock: " + (summary.eval_now ?? "live clock"),
    "- Delay between intents: " + summary.call_delay_ms + " ms",
    "- Retry policy: " + summary.max_retries + " exponential retries; actual retries " + summary.total_retries,
    "- Intents: " + summary.intents_run,
    "- Task success: " + successes + "/" + results.length + " (" + (summary.task_success_rate * 100).toFixed(1) + "%)",
    "- Constraint violations: " + summary.constraint_violations,
    "- Average tool calls: " + summary.average_tool_calls.toFixed(2),
    "- Average latency: " + summary.average_latency_ms.toFixed(0) + " ms",
    "- Average cost: " + (summary.average_cost_usd === null ? "not available" : "$" + summary.average_cost_usd.toFixed(6)),
    "- Cost note: " + summary.cost_note,
    "",
    "| Intent | Success | Tool calls | Retries | Latency (ms) | Cost (USD) | Violations |",
    "|---|---:|---:|---:|---:|---:|---|",
    ...results.map(result =>
      "| " + result.intent_id + " | " + (result.task_success ? "yes" : "no") +
      " | " + result.tool_calls + " | " + result.retry_count + " | " + result.latency_ms + " | " +
      (result.cost_usd === null ? "n/a" : result.cost_usd.toFixed(6)) +
      " | " + (result.violations.join("; ") || "—") + " |"
    ),
    "",
    "These values are generated by the local harness. Do not publish them as independent or hidden-test results."
  ].join("\\n");
  await writeFile(resolve("evals", outputStem + ".md"), markdown, "utf8");
  console.log(JSON.stringify({ ...summary, output: outputStem }, null, 2));
}

main().catch(error => {
  console.error("Evaluation run failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
}).finally(async () => {
  if (!createdUserIds.length) return;
  try {
    const db = getDb();
    await db.delete(users).where(inArray(users.id, createdUserIds));
    await getSqlClient().end({ timeout: 5 });
    console.error("EVAL_CLEANUP: removed " + createdUserIds.length + " synthetic users and cascaded evaluation state.");
  } catch (error) {
    console.error("EVAL_CLEANUP_FAILED:", error instanceof Error ? error.message : "unknown");
    process.exitCode = 1;
  }
});
