import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyLlmError,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GROQ_MODEL,
  describeLlmProviderError,
  getLlmIdentity,
  GROQ_API_BASE_URL,
  resolveFallbackConfig,
  resolveGroqReasoningEffort,
  resolveLlmConfig,
  shouldFallbackBeforeFirstToken
} from "../src/server/llm/provider";

test("Groq uses GROQ_API_KEY and the configured model", () => {
  const config = resolveLlmConfig({
    LLM_PROVIDER: "groq",
    LLM_MODEL: DEFAULT_GROQ_MODEL,
    GROQ_API_KEY: "groq-test-key"
  });

  assert.equal(config.provider, "groq");
  assert.equal(config.apiKey, "groq-test-key");
  assert.equal(config.modelId, DEFAULT_GROQ_MODEL);
  assert.equal(GROQ_API_BASE_URL, "https://api.groq.com/openai/v1");
});

test("Groq is the default provider and model", () => {
  const config = resolveLlmConfig({ GROQ_API_KEY: "groq-test-key" });

  assert.equal(config.provider, "groq");
  assert.equal(config.modelId, DEFAULT_GROQ_MODEL);
});

test("Gemini uses GEMINI_API_KEY and ignores the Groq LLM_MODEL default", () => {
  const env = {
    LLM_PROVIDER: "gemini",
    LLM_MODEL: DEFAULT_GROQ_MODEL,
    GEMINI_API_KEY: "gemini-test-key"
  };
  const config = resolveLlmConfig(env);

  assert.equal(config.provider, "gemini");
  assert.equal(config.apiKey, "gemini-test-key");
  assert.equal(config.modelId, DEFAULT_GEMINI_MODEL);
  assert.deepEqual(getLlmIdentity(env), { provider: "gemini", modelId: DEFAULT_GEMINI_MODEL });
});

test("Groq fallback resolves Gemini independently from the primary model", () => {
  const config = resolveFallbackConfig({
    LLM_PROVIDER: "groq",
    LLM_MODEL: DEFAULT_GROQ_MODEL,
    GROQ_API_KEY: "groq-test-key",
    LLM_FALLBACK_ENABLED: "true",
    LLM_FALLBACK_PROVIDER: "gemini",
    GEMINI_API_KEY: "gemini-test-key",
    GEMINI_MODEL: "gemini-4-hydrogen"
  });

  assert.equal(config?.provider, "gemini");
  assert.equal(config?.modelId, "gemini-4-hydrogen");
});

test("fallback is disabled unless explicitly enabled", () => {
  assert.equal(resolveFallbackConfig({ LLM_PROVIDER: "groq", GROQ_API_KEY: "groq-test-key" }), null);
});

test("unsupported provider values fail closed", () => {
  assert.throws(
    () => resolveLlmConfig({ LLM_PROVIDER: "mistral", GROQ_API_KEY: "groq-test-key" }),
    /Expected "groq" or "gemini"/
  );
});

test("missing provider credentials fail clearly", () => {
  assert.throws(
    () => resolveLlmConfig({ LLM_PROVIDER: "groq", GROQ_API_KEY: "" }),
    /GROQ_API_KEY is required/
  );
  assert.throws(
    () => resolveLlmConfig({ LLM_PROVIDER: "gemini", GEMINI_API_KEY: "" }),
    /GEMINI_API_KEY is required/
  );
});

test("Gemini fallback requires its key when enabled", () => {
  assert.throws(
    () => resolveFallbackConfig({ LLM_PROVIDER: "groq", GROQ_API_KEY: "groq-test-key", LLM_FALLBACK_ENABLED: "true" }),
    /GEMINI_API_KEY is required/
  );
});

test("fallback is allowed only for a Groq 429, 5xx, or timeout before the first token", () => {
  const env = {
    LLM_PROVIDER: "groq",
    LLM_FALLBACK_ENABLED: "true",
    LLM_FALLBACK_PROVIDER: "gemini"
  };

  assert.equal(shouldFallbackBeforeFirstToken({ statusCode: 429 }, false, env), true);
  assert.equal(shouldFallbackBeforeFirstToken({ statusCode: 503 }, false, env), true);
  assert.equal(shouldFallbackBeforeFirstToken({ statusCode: 599 }, false, env), true);
  assert.equal(shouldFallbackBeforeFirstToken({ name: "TimeoutError", message: "Request timed out" }, false, env), true);
  assert.equal(shouldFallbackBeforeFirstToken({ statusCode: 400 }, false, env), false);
  assert.equal(shouldFallbackBeforeFirstToken({ statusCode: 429 }, true, env), false);
  assert.equal(shouldFallbackBeforeFirstToken({ statusCode: 429 }, false, { ...env, LLM_FALLBACK_ENABLED: "false" }), false);
  assert.equal(shouldFallbackBeforeFirstToken({ statusCode: 429 }, false, { ...env, LLM_PROVIDER: "gemini" }), false);
  assert.equal(shouldFallbackBeforeFirstToken({ statusCode: 429 }, false, { ...env, LLM_FALLBACK_PROVIDER: "groq" }), false);
});

test("provider error diagnostics include safe Groq rejection details", () => {
  const detail = describeLlmProviderError({
    statusCode: 400,
    responseBody: JSON.stringify({
      error: {
        type: "invalid_request_error",
        code: "tool_use_failed",
        param: "tools[0].function.parameters",
        message: "Invalid tool schema. api_key=gsk_supersecret1234567890 Bearer gsk_supersecret1234567890"
      }
    })
  });

  assert.match(detail ?? "", /invalid_request_error/);
  assert.match(detail ?? "", /tool_use_failed/);
  assert.match(detail ?? "", /tools\[0\]\.function\.parameters/);
  assert.doesNotMatch(detail ?? "", /gsk_supersecret1234567890/);
  assert.match(detail ?? "", /api_key=\[REDACTED\]/);
  assert.match(detail ?? "", /Bearer \[REDACTED\]/);
});

test("provider diagnostics redact database URLs and API tokens", () => {
  const detail = describeLlmProviderError({
    message: "Request failed with Authorization: Bearer abcdefghijklmnopqrstuvwxyz and postgresql://user:password@host/db"
  });

  assert.doesNotMatch(detail ?? "", /abcdefghijklmnopqrstuvwxyz/);
  assert.doesNotMatch(detail ?? "", /user:password/);
  assert.match(detail ?? "", /REDACTED_DATABASE_URL/);
});

test("Groq GPT-OSS defaults to low reasoning effort and validates overrides", () => {
  assert.equal(resolveGroqReasoningEffort({}), "low");
  assert.equal(resolveGroqReasoningEffort({ GROQ_REASONING_EFFORT: "medium" }), "medium");
  assert.equal(resolveGroqReasoningEffort({ GROQ_REASONING_EFFORT: "HIGH" }), "high");
  assert.throws(
    () => resolveGroqReasoningEffort({ GROQ_REASONING_EFFORT: "extreme" }),
    /GROQ_REASONING_EFFORT must be low, medium, or high/
  );
});

test("429 and quota errors are classified distinctly", () => {
  assert.deepEqual(
    classifyLlmError({ statusCode: 429, responseHeaders: { "retry-after": "3" } }),
    { code: "LLM_RATE_LIMITED", statusCode: 429, retryAfter: "3" }
  );
  assert.equal(
    classifyLlmError({ statusCode: 402, message: "quota exhausted" }).code,
    "LLM_QUOTA_EXCEEDED"
  );
  assert.equal(
    classifyLlmError({ statusCode: 429, message: "Daily token limit reached" }).code,
    "LLM_QUOTA_EXCEEDED"
  );
  assert.equal(
    classifyLlmError({ statusCode: 429, message: "Rate limit reached for TPM", responseHeaders: { "retry-after": "2" } }).code,
    "LLM_RATE_LIMITED"
  );
});
