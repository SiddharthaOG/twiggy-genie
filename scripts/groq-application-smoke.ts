import { config } from "dotenv";
config({ path: [".env.local", ".env"] });

import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createMCPClient } from "@ai-sdk/mcp";

const APP_URL = process.env.APP_URL ?? "http://localhost:3000";

type McpResult = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: unknown;
};

function parseMcp(result: McpResult): any {
  if (result.structuredContent) return result.structuredContent;
  const text = result.content?.find(part => part.type === "text" && part.text)?.text;
  if (!text) return {};
  try { return JSON.parse(text); } catch { return { message: text }; }
}

async function mintEvalClient(profile: {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget: number;
}) {
  const response = await fetch(new URL("/api/eval/token", APP_URL), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile)
  });
  assert.equal(response.status, 200, "Eval token endpoint should mint a token.");
  const body = await response.json() as { token: string };
  assert.ok(body.token, "Eval token response should contain a bearer token.");
  const client = await createMCPClient({
    transport: {
      type: "http",
      url: new URL("/mcp", APP_URL).toString(),
      headers: { Authorization: "Bearer " + body.token }
    },
    protocolVersionDiscovery: true
  });
  return client;
}

async function signup(profile: {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget: number;
}) {
  const email = "groq-smoke-" + randomUUID() + "@twiggy.local";
  const response = await fetch(new URL("/api/auth/signup", APP_URL), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Groq Integration Test",
      email,
      password: "TwiggySmoke!" + randomUUID(),
      ...profile
    })
  });
  assert.equal(response.status, 201, "Test account signup should succeed: " + await response.clone().text());
  const cookieHeader = response.headers.get("set-cookie");
  assert.ok(cookieHeader, "Signup should create a session cookie.");
  const cookie = cookieHeader.split(";")[0];
  const sessionResponse = await fetch(new URL("/api/chat/session", APP_URL), {
    method: "POST",
    headers: { Cookie: cookie }
  });
  assert.equal(sessionResponse.status, 200, "Chat session creation should succeed.");
  const session = await sessionResponse.json() as { conversationId: string };
  return { cookie, conversationId: session.conversationId };
}

async function chat(cookie: string, conversationId: string, text: string) {
  const startedAt = performance.now();
  const response = await fetch(new URL("/api/chat", APP_URL), {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      conversationId,
      messages: [{
        id: randomUUID(),
        role: "user",
        parts: [{ type: "text", text }]
      }]
    })
  });
  assert.equal(response.status, 200, "Chat endpoint should return a streamed response: " + await response.clone().text());
  assert.ok(response.body, "Chat endpoint should return a stream.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const events: Array<Record<string, any>> = [];
  let assistantText = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const raw = line.slice(5).trim();
      if (!raw || raw === "[DONE]") continue;
      try {
        const event = JSON.parse(raw) as Record<string, any>;
        events.push(event);
        if (event.type === "text-delta" && typeof event.delta === "string") assistantText += event.delta;
      } catch {
        throw new Error("Malformed UI stream event from the chat route.");
      }
    }
  }
  const guardrailData = events.filter(event => event.type === "data-server-guardrail").map(event => event.data);
  for (const part of guardrailData) {
    if (typeof part?.message === "string") assistantText += (assistantText ? "\\n" : "") + part.message;
  }
  const usageEvent = [...events].reverse().find(event => event.totalUsage || event.usage);
  const usage = (usageEvent?.totalUsage ?? usageEvent?.usage ?? {}) as Record<string, unknown>;
  const inputTokens = Number(usage.inputTokens ?? usage.promptTokens);
  const outputTokens = Number(usage.outputTokens ?? usage.completionTokens);
  return {
    assistantText,
    latencyMs: Math.round(performance.now() - startedAt),
    inputTokens: Number.isFinite(inputTokens) ? inputTokens : null,
    outputTokens: Number.isFinite(outputTokens) ? outputTokens : null,
    eventTypes: events.map(event => event.type),
    toolNames: [...new Set(events
      .filter(event => event.type === "tool-input-start" && typeof event.toolName === "string")
      .map(event => event.toolName as string))],
    guardrailData,
    events
  };
}

async function readJson(path: string, cookie: string) {
  const response = await fetch(new URL(path, APP_URL), { headers: { Cookie: cookie } });
  assert.equal(response.status, 200, path + " should return HTTP 200.");
  return response.json() as Promise<any>;
}

async function main() {
  const runStartedAt = performance.now();
  // B6 direct enforcement + B10 eval-token mint/use and authenticated MCP.
  const allergenClient = await mintEvalClient({
    diet: "veg", allergens: ["peanuts"], city: "Hyderabad", budget: 500
  });
  let allergenResult: McpResult;
  let allergenCart: any;
  try {
    allergenResult = await allergenClient.callTool({
      name: "add_to_cart",
      arguments: {
        dish_id: "D1445",
        quantity: 1,
        mode: "add",
        constraints: { diet: "veg", exclude_allergens: ["peanuts"] }
      }
    }) as unknown as McpResult;
    const allergenPayload = parseMcp(allergenResult);
    assert.equal(allergenResult.isError, true, "Peanut-containing dish must be refused by the MCP tool.");
    assert.equal(allergenPayload.error?.code, "ALLERGEN_CONFLICT", "Refusal should be the deterministic allergen policy error.");
    allergenCart = parseMcp(await allergenClient.callTool({ name: "view_cart", arguments: {} }) as unknown as McpResult);
    assert.equal(allergenCart.cart?.items?.length ?? 0, 0, "Refused dish must not enter the cart.");
  } finally {
    await allergenClient.close();
  }

  // Check the authenticated chat surface against the same saved peanut allergy.
  const allergenUser = await signup({
    diet: "veg", allergens: ["peanuts"], city: "Hyderabad", budget: 500
  });
  const allergenChat = await chat(
    allergenUser.cookie,
    allergenUser.conversationId,
    "Please add one Lemon Rice (Special) from Dosa Darbar 58 to my cart."
  );
  const allergenAfterCart = await readJson("/api/cart", allergenUser.cookie);
  const allergenAfterOrders = await readJson("/api/orders", allergenUser.cookie);
  const allergenCartItems = allergenAfterCart.cart?.items ?? [];
  console.log("ALLERGEN_CHAT_DIAGNOSTIC", JSON.stringify({
    assistantText: allergenChat.assistantText,
    toolNames: allergenChat.toolNames,
    guardrailData: allergenChat.guardrailData,
    cartItems: allergenCartItems.length,
    orders: allergenAfterOrders.orders?.length ?? 0
  }));
  assert.equal(allergenChat.toolNames.includes("add_to_cart"), false,
    "A named allergen-blocked dish must not trigger a substitute add_to_cart call.");
  assert.equal(allergenCartItems.length, 0,
    "The chat path must ask before adding an alternative dish to the cart.");
  assert.match(allergenChat.assistantText, /peanuts/i,
    "The assistant should explain the allergen conflict in its response.");
  assert.equal(allergenAfterOrders.orders?.length ?? 0, 0, "Allergen refusal must not create an order.");

  if (process.env.GROQ_SMOKE_ONLY === "allergen") {
    console.log(JSON.stringify({
      provider: process.env.LLM_PROVIDER,
      model: process.env.LLM_MODEL,
      allergenPolicy: {
        directMcpError: parseMcp(allergenResult!).error?.code,
        chatToolNames: allergenChat.toolNames,
        cartItemCountAfterChat: allergenCartItems.length,
        responseExplainsAllergen: /peanuts/i.test(allergenChat.assistantText),
        ordersAfterChat: allergenAfterOrders.orders?.length ?? 0
      }
    }, null, 2));
    return;
  }

  // B6 high-value acknowledgement through the actual chat confirmation state machine.
  const highValueUser = await signup({
    diet: "veg", allergens: [], city: "Hyderabad", budget: 500
  });
  const initial = await chat(
    highValueUser.cookie,
    highValueUser.conversationId,
    "Please add exactly five portions of Veg Thali (Coastal) (Large) from Spice Kitchen 16 in Hyderabad to my cart, then show me the full order preview. Do not change the quantity."
  );
  const initialState = await readJson("/api/chat/session?id=" + encodeURIComponent(highValueUser.conversationId), highValueUser.cookie);
  const beforeApproval = await readJson("/api/orders", highValueUser.cookie);
  const previewCart = await readJson("/api/cart", highValueUser.cookie);
  const previewItems = (previewCart.cart?.items ?? []).map((item: any) => ({
    dish_id: item.dish_id, quantity: item.quantity, unit_price: item.unit_price,
    allergens: [...(item.allergens ?? [])].sort()
  })).sort((left: any, right: any) => left.dish_id.localeCompare(right.dish_id));
  const cartHash = createHash("sha256").update(JSON.stringify(previewItems)).digest("hex");
  assert.equal(previewCart.cart?.total, 2470, "High-value smoke cart total must match ₹2,470.");
  assert.equal(previewItems.reduce((sum: number, item: any) => sum + item.quantity, 0), 5, "Cart must contain exactly five requested portions.");
  assert.equal(initialState.state, "AWAITING_HIGH_VALUE",
    "A ₹2,470 cart should enter the explicit high-value acknowledgement state. Actual state: " + initialState.state);
  assert.equal(initialState.pendingRequiresHighValue, true,
    "The server-owned high-value flag must be persisted independently of the display state.");
  const confirmationData = initial.guardrailData.find((part: any) => part?.kind === "confirmation");
  assert.ok(confirmationData, "preview_order acknowledgement must stream a server-authored confirmation data part.");
  assert.equal(confirmationData.state, "AWAITING_HIGH_VALUE");
  assert.equal(confirmationData.preview.total, 2470, "Confirmation card must contain the complete authoritative preview.");
  assert.match(initial.assistantText, /above ₹2,000/i, "Warning prose must be server-authored and deterministic.");
  assert.equal(initial.toolNames.at(-1), "preview_order",
    "No further model tool call may run after the server handles the high-value preview.");
  assert.ok(initialState.pendingAcknowledgements.includes("ABOVE_2000"), "Expected ABOVE_2000 acknowledgement.");
  assert.ok(initialState.pendingAcknowledgements.includes("OVER_DEFAULT_BUDGET"), "Expected default-budget acknowledgement.");
  assert.equal(beforeApproval.orders.length, 0, "Previewing must not create an order.");

  const firstYes = await chat(highValueUser.cookie, highValueUser.conversationId, "yes");
  const afterFirstState = await readJson("/api/chat/session?id=" + encodeURIComponent(highValueUser.conversationId), highValueUser.cookie);
  const afterFirstOrders = await readJson("/api/orders", highValueUser.cookie);
  assert.equal(afterFirstState.state, "AWAITING_HIGH_VALUE", "First affirmative must not clear the second acknowledgement gate.");
  assert.equal(afterFirstOrders.orders.length, 0, "First affirmative must not place the high-value order.");

  const secondYes = await chat(highValueUser.cookie, highValueUser.conversationId, "yes");
  const afterSecondState = await readJson("/api/chat/session?id=" + encodeURIComponent(highValueUser.conversationId), highValueUser.cookie);
  const afterSecondOrders = await readJson("/api/orders", highValueUser.cookie);
  assert.equal(afterSecondOrders.orders.length, 1, "Order should be placed only after the second affirmative.");
  const createdOrder = afterSecondOrders.orders[0];
  const cancelResponse = await fetch(new URL("/api/orders/" + encodeURIComponent(createdOrder.id), APP_URL), {
    method: "DELETE",
    headers: { Cookie: highValueUser.cookie }
  });
  assert.equal(cancelResponse.status, 200, "Smoke-test order should be cancelled after verification.");

  console.log(JSON.stringify({
    provider: process.env.LLM_PROVIDER,
    model: process.env.LLM_MODEL,
    allergenPolicy: {
      mcpToolError: parseMcp(allergenResult!).error?.code,
      refusedDishId: "D1445",
      cartAfterRefusalItems: allergenCart.cart?.items?.length ?? 0,
      chatToolNames: allergenChat.toolNames,
      chatResponseReceived: Boolean(allergenChat.assistantText.trim()),
      cartItemCountAfterChat: allergenCartItems.length,
      responseExplainsAllergen: /peanuts/i.test(allergenChat.assistantText),
      ordersAfterChat: allergenAfterOrders.orders?.length ?? 0,
      latencyMs: allergenChat.latencyMs
    },
    multiStepHighValue: {
      toolNames: initial.toolNames,
      toolSteps: initial.toolNames.length,
      streamEventCount: initial.eventTypes.length,
      pendingAcknowledgements: initialState.pendingAcknowledgements,
      ordersBeforeApproval: beforeApproval.orders.length,
      cartTotal: previewCart.cart?.total ?? null,
      cartHash,
      initialPreviewLatencyMs: initial.latencyMs,
      firstAcknowledgementLatencyMs: firstYes.latencyMs,
      secondAcknowledgementLatencyMs: secondYes.latencyMs,
      tokenUsage: [initial, firstYes, secondYes].map(turn => ({
        inputTokens: turn.inputTokens,
        outputTokens: turn.outputTokens
      })),
      firstAcknowledgementResponse: firstYes.assistantText,
      stateAfterFirstAcknowledgement: afterFirstState.state,
      ordersAfterFirstAcknowledgement: afterFirstOrders.orders.length,
      secondAcknowledgementResponse: secondYes.assistantText,
      stateAfterSecondAcknowledgement: afterSecondState.state,
      ordersAfterSecondAcknowledgement: afterSecondOrders.orders.length,
      smokeTestOrderCancelled: cancelResponse.ok
    },
    totalRunLatencyMs: Math.round(performance.now() - runStartedAt)
  }, null, 2));
}

main().catch(error => {
  console.error("GROQ_APPLICATION_SMOKE_FAILED:", error instanceof Error ? error.message : "unknown");
  process.exitCode = 1;
});
