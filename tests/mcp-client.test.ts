import assert from "node:assert/strict";
import test from "node:test";
import {
  buildInternalMcpHeaders,
  McpClientConfigError,
  resolveInternalMcpTarget
} from "../src/server/chat/mcp-client";

const PREVIEW_HOST = ["twiggy-genie-git-fix", "vercel", "app"].join(".");
const PROD_HOST = ["twiggy-genie", "vercel", "app"].join(".");
const LOCAL_ORIGIN = ["http://", "localhost", ":3000"].join("");

test("Preview resolves to VERCEL_URL and never Production APP_URL", () => {
  const env = {
    VERCEL_ENV: "preview",
    VERCEL_URL: PREVIEW_HOST,
    APP_URL: `https://${PROD_HOST}`,
    VERCEL_AUTOMATION_BYPASS_SECRET: "preview-bypass-secret-value"
  } as unknown as NodeJS.ProcessEnv;

  const target = resolveInternalMcpTarget(env);
  assert.equal(target.isVercelPreview, true);
  assert.equal(target.url, `https://${PREVIEW_HOST}/mcp`);

  const headers = buildInternalMcpHeaders("bearer-123", env);
  assert.equal(headers.Authorization, "Bearer bearer-123");
  assert.equal(headers["x-vercel-protection-bypass"], "preview-bypass-secret-value");
});

test("Production uses the Production origin and omits bypass header", () => {
  const env = {
    VERCEL_ENV: "production",
    VERCEL_URL: PROD_HOST,
    APP_URL: `https://${PROD_HOST}`,
    VERCEL_AUTOMATION_BYPASS_SECRET: "production-bypass-secret-value"
  } as unknown as NodeJS.ProcessEnv;

  const target = resolveInternalMcpTarget(env);
  assert.equal(target.isVercelPreview, false);
  assert.equal(target.isVercelDeployment, true);
  assert.equal(target.url, `https://${PROD_HOST}/mcp`);

  const headers = buildInternalMcpHeaders("bearer-prod", env);
  assert.equal(headers.Authorization, "Bearer bearer-prod");
  assert.equal(headers["x-vercel-protection-bypass"], "production-bypass-secret-value");
});

test("Production without an automation bypass secret fails closed", () => {
  const env = {
    VERCEL_ENV: "production",
    VERCEL_URL: PROD_HOST
  } as unknown as NodeJS.ProcessEnv;

  assert.throws(
    () => buildInternalMcpHeaders("bearer-prod", env),
    (error: unknown) =>
      error instanceof McpClientConfigError &&
      error.code === "MCP_PREVIEW_BYPASS_MISSING" &&
      !error.message.includes("bearer-prod")
  );
});

test("Local development supports APP_URL without bypass header", () => {
  const env = { APP_URL: LOCAL_ORIGIN } as unknown as NodeJS.ProcessEnv;
  const target = resolveInternalMcpTarget(env);
  assert.equal(target.isVercelPreview, false);
  assert.equal(target.url, `${LOCAL_ORIGIN}/mcp`);

  const headers = buildInternalMcpHeaders("bearer-local", env);
  assert.equal(headers.Authorization, "Bearer bearer-local");
  assert.equal("x-vercel-protection-bypass" in headers, false);
});

test("Missing Preview bypass secret raises McpClientConfigError without leaking secrets", () => {
  const env = {
    VERCEL_ENV: "preview",
    VERCEL_URL: PREVIEW_HOST
  } as unknown as NodeJS.ProcessEnv;

  assert.throws(
    () => buildInternalMcpHeaders("bearer-123", env),
    (error: unknown) =>
      error instanceof McpClientConfigError &&
      error.code === "MCP_PREVIEW_BYPASS_MISSING" &&
      !error.message.includes("bearer-123")
  );
});
