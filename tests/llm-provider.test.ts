import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyLlmError,
  getLlmIdentity,
  resolveGroqReasoningEffort,
  resolveLlmConfig
} from "../src/server/llm/provider";

test("Groq uses GROQ_API_KEY, its OpenAI-compatible base URL, and the configured model", () => {
  const config = resolveLlmConfig({
    LLM_PROVIDER: "groq",
    LLM_MODEL: "openai/gpt-oss-120b",
    GROQ_API_KEY: "groq-test-key",
    OPENAI_API_KEY: ""
  });

  assert.equal(config.provider, "groq");
  assert.equal(config.apiKey, "groq-test-key");
  assert.equal(config.baseURL, "https://api.groq.com/openai/v1");
  assert.equal(config.modelId, "openai/gpt-oss-120b");
});

test("Groq is the default provider and default model", () => {
  const config = resolveLlmConfig({ GROQ_API_KEY: "groq-test-key" });

  assert.equal(config.provider, "groq");
  assert.equal(config.modelId, "openai/gpt-oss-120b");
});

test("OpenAI remains an explicit rollback choice and honors OPENAI_MODEL", () => {
  const config = resolveLlmConfig({
    LLM_PROVIDER: "openai",
    OPENAI_API_KEY: "openai-test-key",
    OPENAI_MODEL: "gpt-4.1-mini",
    LLM_MODEL: "openai/gpt-oss-120b"
  });

  assert.equal(config.provider, "openai");
  assert.equal(config.modelId, "gpt-4.1-mini");
  assert.equal(config.baseURL, undefined);
});

test("Groq configuration can switch back to OpenAI without reusing the Groq model id", () => {
  assert.deepEqual(
    getLlmIdentity({
      LLM_PROVIDER: "openai",
      LLM_MODEL: "openai/gpt-oss-120b",
      OPENAI_API_KEY: "openai-test-key"
    }),
    { provider: "openai", modelId: "gpt-4.1-mini" }
  );
});

test("missing provider credentials fail clearly without fallback", () => {
  assert.throws(
    () => resolveLlmConfig({ LLM_PROVIDER: "groq", GROQ_API_KEY: "", OPENAI_API_KEY: "available" }),
    /GROQ_API_KEY is required/
  );
  assert.throws(
    () => resolveLlmConfig({ LLM_PROVIDER: "openai", OPENAI_API_KEY: "", GROQ_API_KEY: "available" }),
    /OPENAI_API_KEY is required/
  );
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
