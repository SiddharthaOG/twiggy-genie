import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { applyMcpCors, handleMcpCorsOptions } from "../src/server/mcp/cors";

const originalAllowedOrigins = process.env.MCP_ALLOWED_ORIGINS;

afterEach(() => {
  if (originalAllowedOrigins === undefined) delete process.env.MCP_ALLOWED_ORIGINS;
  else process.env.MCP_ALLOWED_ORIGINS = originalAllowedOrigins;
});

test("MCP wildcard CORS allows browser preflight with bearer headers and no cookie credentials", () => {
  process.env.MCP_ALLOWED_ORIGINS = "*";
  const request = new Request("https://example.test/mcp", {
    method: "OPTIONS",
    headers: {
      Origin: "https://client.example",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "authorization,content-type,mcp-protocol-version"
    }
  });
  const response = handleMcpCorsOptions(request);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal(response.headers.get("Access-Control-Allow-Methods"), "GET, POST, OPTIONS");
  assert.match(response.headers.get("Access-Control-Allow-Headers") ?? "", /Authorization/i);
  assert.match(response.headers.get("Access-Control-Allow-Headers") ?? "", /Mcp-Protocol-Version/i);
  assert.match(response.headers.get("Access-Control-Expose-Headers") ?? "", /WWW-Authenticate/i);
  assert.equal(response.headers.get("Access-Control-Allow-Credentials"), null);
});

test("MCP CORS preserves response headers and existing Vary while decorating 401 responses", async () => {
  process.env.MCP_ALLOWED_ORIGINS = "*";
  const request = new Request("https://example.test/mcp", {
    method: "POST",
    headers: { Origin: "https://client.example" }
  });
  const original = Response.json({ error: "missing bearer token" }, {
    status: 401,
    headers: { "WWW-Authenticate": 'Bearer error="invalid_token"', Vary: "Accept-Encoding" }
  });
  const response = applyMcpCors(request, original);
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal(response.headers.get("WWW-Authenticate"), 'Bearer error="invalid_token"');
  assert.equal(response.headers.get("Vary"), "Accept-Encoding, Origin");
  assert.deepEqual(await response.json(), { error: "missing bearer token" });
});

test("MCP CORS honors an explicit origin allowlist", () => {
  process.env.MCP_ALLOWED_ORIGINS = "https://client.example,https://other.example";
  const allowed = handleMcpCorsOptions(new Request("https://example.test/mcp", {
    method: "OPTIONS",
    headers: { Origin: "https://client.example" }
  }));
  const denied = handleMcpCorsOptions(new Request("https://example.test/mcp", {
    method: "OPTIONS",
    headers: { Origin: "https://unlisted.example" }
  }));
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("Access-Control-Allow-Origin"), "https://client.example");
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("Access-Control-Allow-Origin"), null);
});

test("MCP CORS allows server-to-server requests without an Origin header", async () => {
  process.env.MCP_ALLOWED_ORIGINS = "https://client.example";
  const request = new Request("https://example.test/mcp", { method: "POST" });
  const original = new Response("ok", { status: 200 });
  assert.equal(applyMcpCors(request, original), original);
  assert.equal(handleMcpCorsOptions(new Request("https://example.test/mcp", { method: "OPTIONS" })).status, 204);
});

test("MCP CORS rejects disallowed actual requests before MCP authentication/dispatch", () => {
  process.env.MCP_ALLOWED_ORIGINS = "https://client.example";
  const request = new Request("https://example.test/mcp", {
    method: "POST",
    headers: { Origin: "https://unlisted.example" }
  });
  const response = applyMcpCors(request, new Response("should not be exposed"));
  assert.equal(response.status, 403);
});
