import { createGroq } from "@ai-sdk/groq";
import { createOpenAI } from "@ai-sdk/openai";

export const GROQ_API_BASE_URL = "https://api.groq.com/openai/v1";

export type LlmProviderName = "groq" | "openai";

export interface LlmIdentity {
  provider: LlmProviderName;
  modelId: string;
}

type LlmEnvironment = Record<string, string | undefined>;

interface LlmConfig extends LlmIdentity {
  apiKey: string;
  baseURL?: string;
}

/** Resolve one explicit provider. Groq is the default; cross-provider fallback is never implicit. */
export function resolveLlmConfig(env: LlmEnvironment = process.env): LlmConfig {
  const provider = (env.LLM_PROVIDER?.trim().toLowerCase() || "groq") as LlmProviderName;

  if (provider === "groq") {
    const apiKey = env.GROQ_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("GROQ_API_KEY is required when LLM_PROVIDER=groq.");
    }

    return {
      provider,
      apiKey,
      baseURL: GROQ_API_BASE_URL,
      modelId: env.LLM_MODEL?.trim() || "openai/gpt-oss-120b"
    };
  }

  if (provider === "openai") {
    const apiKey = env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("OPENAI_API_KEY is required when LLM_PROVIDER=openai.");
    }

    const configuredModel = env.LLM_MODEL?.trim();
    const modelId = env.OPENAI_MODEL?.trim()
      || (configuredModel && !configuredModel.startsWith("openai/") ? configuredModel : undefined)
      || "gpt-4.1-mini";

    return { provider, apiKey, modelId };
  }

  throw new Error(`Unsupported LLM_PROVIDER "${provider}". Expected "groq" or "openai".`);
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

export function createChatModel() {
  const config = resolveLlmConfig();

  if (config.provider === "groq") {
    const provider = createGroq({ apiKey: config.apiKey, baseURL: config.baseURL });
    return {
      providerName: config.provider,
      modelId: config.modelId,
      model: provider(config.modelId)
    };
  }

  const provider = createOpenAI({ apiKey: config.apiKey });
  return {
    providerName: config.provider,
    modelId: config.modelId,
    model: provider.chat(config.modelId)
  };
}

export interface LlmErrorInfo {
  code: "LLM_RATE_LIMITED" | "LLM_QUOTA_EXCEEDED" | "LLM_PROVIDER_ERROR";
  statusCode: number | null;
  retryAfter: string | null;
}

export function classifyLlmError(error: unknown): LlmErrorInfo {
  const value = error && typeof error === "object"
    ? error as { statusCode?: unknown; status?: unknown; responseHeaders?: unknown; message?: unknown }
    : {};

  const statusValue = typeof value.statusCode === "number"
    ? value.statusCode
    : typeof value.status === "number" ? value.status : null;
  const headers = value.responseHeaders && typeof value.responseHeaders === "object"
    ? value.responseHeaders as Record<string, unknown>
    : {};
  const retryAfterEntry = Object.entries(headers).find(([key]) => key.toLowerCase() === "retry-after");
  const retryAfter = typeof retryAfterEntry?.[1] === "string" ? retryAfterEntry[1] : null;
  const message = typeof value.message === "string" ? value.message.toLowerCase() : "";

  if (statusValue === 402 || /quota|insufficient_quota|billing limit|daily.*limit|limit.*daily|tokens per day|requests per day|\btpd\b/.test(message)) {
    return { code: "LLM_QUOTA_EXCEEDED", statusCode: statusValue, retryAfter: null };
  }
  if (statusValue === 429) {
    return { code: "LLM_RATE_LIMITED", statusCode: statusValue, retryAfter };
  }
  return { code: "LLM_PROVIDER_ERROR", statusCode: statusValue, retryAfter: null };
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
