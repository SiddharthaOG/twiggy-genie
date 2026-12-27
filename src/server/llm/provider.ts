import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";

export const GROQ_API_BASE_URL = "https://api.groq.com/openai/v1";
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";

export type LlmProviderName = "groq" | "gemini";

export interface LlmIdentity {
  provider: LlmProviderName;
  modelId: string;
}

export interface LlmConfig extends LlmIdentity {
  apiKey: string;
}

type LlmEnvironment = Record<string, string | undefined>;

export function resolveLlmProvider(env: LlmEnvironment = process.env): LlmProviderName {
  const provider = (env.LLM_PROVIDER?.trim().toLowerCase() || "groq") as LlmProviderName;
  if (provider !== "groq" && provider !== "gemini") {
    throw new Error(`Unsupported LLM_PROVIDER "${provider}". Expected "groq" or "gemini".`);
  }
  return provider;
}

export function resolveLlmConfig(
  env: LlmEnvironment = process.env,
  providerName = resolveLlmProvider(env)
): LlmConfig {
  if (providerName === "groq") {
    const apiKey = env.GROQ_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("GROQ_API_KEY is required when LLM_PROVIDER=groq.");
    }
    return {
      provider: "groq",
      apiKey,
      modelId: env.LLM_MODEL?.trim() || DEFAULT_GROQ_MODEL
    };
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is required when LLM_PROVIDER=gemini or Gemini fallback is enabled.");
  }
  return {
    provider: "gemini",
    apiKey,
    modelId: env.GEMINI_MODEL?.trim()
      || (env.LLM_MODEL?.trim().startsWith("gemini-") ? env.LLM_MODEL.trim() : DEFAULT_GEMINI_MODEL)
  };
}

export function resolveFallbackConfig(env: LlmEnvironment = process.env): LlmConfig | null {
  if (env.LLM_FALLBACK_ENABLED?.trim().toLowerCase() !== "true") return null;
  if (resolveLlmProvider(env) !== "groq") return null;

  const fallbackProvider = env.LLM_FALLBACK_PROVIDER?.trim().toLowerCase() || "gemini";
  if (fallbackProvider !== "gemini") {
    throw new Error(`Unsupported LLM_FALLBACK_PROVIDER "${fallbackProvider}". Expected "gemini".`);
  }
  return resolveLlmConfig(env, "gemini");
}

export type GroqReasoningEffort = "low" | "medium" | "high";

export function resolveGroqReasoningEffort(env: LlmEnvironment = process.env): GroqReasoningEffort {
  const effort = env.GROQ_REASONING_EFFORT?.trim().toLowerCase() || "low";
  if (effort !== "low" && effort !== "medium" && effort !== "high") {
    throw new Error("GROQ_REASONING_EFFORT must be low, medium, or high.");
  }
  return effort;
}

export function getLlmIdentity(env: LlmEnvironment = process.env): LlmIdentity {
  const { provider, modelId } = resolveLlmConfig(env);
  return { provider, modelId };
}

export function createChatModel(providerName = resolveLlmProvider()) {
  const config = resolveLlmConfig(process.env, providerName);
  if (config.provider === "groq") {
    const provider = createGroq({ apiKey: config.apiKey, baseURL: GROQ_API_BASE_URL });
    return {
      providerName: config.provider,
      modelId: config.modelId,
      model: provider(config.modelId)
    };
  }

  const provider = createGoogleGenerativeAI({ apiKey: config.apiKey });
  return {
    providerName: config.provider,
    modelId: config.modelId,
    model: provider(config.modelId)
  };
}

export interface LlmErrorInfo {
  code: "LLM_RATE_LIMITED" | "LLM_QUOTA_EXCEEDED" | "LLM_PROVIDER_ERROR";
  statusCode: number | null;
  retryAfter: string | null;
}

function asErrorRecord(error: unknown): Record<string, unknown> {
  return error && typeof error === "object" ? error as Record<string, unknown> : {};
}

function redactProviderDiagnostic(value: string): string {
  return value
    .replace(/Bearer\s+[^\s"'<>]+/gi, "Bearer [REDACTED]")
    .replace(/\b(?:gsk_|sk-)[A-Za-z0-9_-]{10,}\b/g, "[REDACTED_KEY]")
    .replace(/postgres(?:ql)?:\/\/[^\s"'<>]+/gi, "[REDACTED_DATABASE_URL]")
    .replace(/(api[_-]?key|token|secret)\s*[:=]\s*["']?[^,\s"'{}]+/gi, "$1=[REDACTED]")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 500);
}

function extractProviderDiagnostic(error: unknown, depth = 0): string | null {
  if (depth > 3) return null;
  const record = asErrorRecord(error);
  const body = record.responseBody ?? record.body;
  if (typeof body === "string") {
    try {
      const parsed = JSON.parse(body) as unknown;
      const parsedRecord = asErrorRecord(parsed);
      const errorRecord = asErrorRecord(parsedRecord.error ?? parsedRecord);
      const fields = ["type", "code", "param", "message"]
        .map((key) => errorRecord[key])
        .filter((item): item is string => typeof item === "string" && item.length > 0);
      if (fields.length) return fields.join(" / ");
    } catch {
      if (body.trim()) return body;
    }
  } else if (body && typeof body === "object") {
    const bodyRecord = asErrorRecord(body);
    const errorRecord = asErrorRecord(bodyRecord.error ?? bodyRecord);
    const fields = ["type", "code", "param", "message"]
      .map((key) => errorRecord[key])
      .filter((item): item is string => typeof item === "string" && item.length > 0);
    if (fields.length) return fields.join(" / ");
  }
  if (typeof record.message === "string" && record.message.trim()) return record.message;
  return record.cause ? extractProviderDiagnostic(record.cause, depth + 1) : null;
}

/** A short, credential-redacted provider error detail for server logs only. */
export function describeLlmProviderError(error: unknown): string | null {
  const detail = extractProviderDiagnostic(error);
  return detail ? redactProviderDiagnostic(detail) : null;
}

function readStatusCode(error: unknown, depth = 0): number | null {
  if (depth > 3) return null;
  const value = asErrorRecord(error);
  const statusCode = typeof value.statusCode === "number"
    ? value.statusCode
    : typeof value.status === "number" ? value.status : null;
  return statusCode ?? (value.cause ? readStatusCode(value.cause, depth + 1) : null);
}

function readRetryAfter(error: unknown, depth = 0): string | null {
  if (depth > 3) return null;
  const value = asErrorRecord(error);
  const headers = value.responseHeaders ?? value.headers;
  if (headers && typeof headers === "object") {
    const candidate = headers as { get?: (name: string) => string | null } & Record<string, unknown>;
    const headerValue = typeof candidate.get === "function"
      ? candidate.get("retry-after")
      : Object.entries(candidate).find(([key]) => key.toLowerCase() === "retry-after")?.[1];
    if (typeof headerValue === "string") return headerValue;
  }
  return value.cause ? readRetryAfter(value.cause, depth + 1) : null;
}

function hasTimeoutSignal(error: unknown, depth = 0): boolean {
  if (depth > 3) return false;
  const value = asErrorRecord(error);
  const name = typeof value.name === "string" ? value.name : "";
  const message = typeof value.message === "string" ? value.message : "";
  if (/timeout|timed out|etimedout|econnaborted|und_err_connect_timeout/i.test(`${name} ${message}`)) return true;
  return value.cause ? hasTimeoutSignal(value.cause, depth + 1) : false;
}

export function isEligibleFallbackError(error: unknown): boolean {
  const statusCode = readStatusCode(error);
  return statusCode === 429 || (statusCode !== null && statusCode >= 500 && statusCode <= 599) || hasTimeoutSignal(error);
}

export function shouldFallbackBeforeFirstToken(
  error: unknown,
  firstTokenEmitted: boolean,
  env: LlmEnvironment = process.env
): boolean {
  if (firstTokenEmitted || env.LLM_FALLBACK_ENABLED?.trim().toLowerCase() !== "true") return false;
  if (resolveLlmProvider(env) !== "groq") return false;
  if ((env.LLM_FALLBACK_PROVIDER?.trim().toLowerCase() || "gemini") !== "gemini") return false;
  return isEligibleFallbackError(error);
}

export function classifyLlmError(error: unknown): LlmErrorInfo {
  const statusCode = readStatusCode(error);
  const retryAfter = readRetryAfter(error);
  const message = String(asErrorRecord(error).message ?? "").toLowerCase();

  if (statusCode === 402 || /quota|insufficient_quota|billing limit|daily.*limit|limit.*daily|tokens per day|requests per day|\btpd\b/.test(message)) {
    return { code: "LLM_QUOTA_EXCEEDED", statusCode, retryAfter: null };
  }
  if (statusCode === 429) {
    return { code: "LLM_RATE_LIMITED", statusCode, retryAfter };
  }
  return { code: "LLM_PROVIDER_ERROR", statusCode, retryAfter: null };
}

export function llmUserErrorMessage(error: unknown): string {
  const info = classifyLlmError(error);
  if (info.code === "LLM_RATE_LIMITED") {
    return info.retryAfter
      ? `Genie has hit the model provider's request or token limit. Please try again in ${info.retryAfter}.`
      : "Genie has hit the model provider's request or token limit. Please try again shortly.";
  }
  if (info.code === "LLM_QUOTA_EXCEEDED") {
    return "Genie's model provider quota is unavailable. Please check the provider's usage and billing limits.";
  }
  return "Genie could not complete this response. Please try again.";
}
