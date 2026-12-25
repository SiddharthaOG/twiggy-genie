const MCP_CORS_METHODS = "GET, POST, OPTIONS";
const MCP_CORS_HEADERS = "Accept, Authorization, Content-Type, Last-Event-ID, Mcp-Protocol-Version, Mcp-Session-Id";
const MCP_CORS_EXPOSE_HEADERS = "Mcp-Protocol-Version, Mcp-Session-Id, WWW-Authenticate";
const MCP_CORS_MAX_AGE_SECONDS = "86400";

function configuredOrigins(): string[] {
  const raw = process.env.MCP_ALLOWED_ORIGINS;
  if (!raw?.trim()) return ["*"];
  return raw.split(",").map((origin) => origin.trim()).filter(Boolean);
}

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return true;
  const allowed = configuredOrigins();
  return allowed.includes("*") || allowed.includes(origin);
}

function corsHeaders(origin: string | null): Headers {
  const headers = new Headers({
    "Access-Control-Allow-Methods": MCP_CORS_METHODS,
    "Access-Control-Allow-Headers": MCP_CORS_HEADERS,
    "Access-Control-Expose-Headers": MCP_CORS_EXPOSE_HEADERS,
    "Access-Control-Max-Age": MCP_CORS_MAX_AGE_SECONDS
  });
  if (origin) {
    headers.set("Access-Control-Allow-Origin", configuredOrigins().includes("*") ? "*" : origin);
  }
  return headers;
}

/**
 * MCP uses explicit bearer tokens rather than cookie sessions. Wildcard CORS
 * is therefore supported without Access-Control-Allow-Credentials; the bearer
 * token remains mandatory and is validated by withMcpAuth on every request.
 */
export function applyMcpCors(request: Request, response: Response): Response {
  const origin = request.headers.get("origin");
  if (!isAllowedOrigin(origin)) {
    return Response.json({ error: "Origin is not allowed." }, { status: 403 });
  }
  if (!origin) return response;

  const headers = new Headers(response.headers);
  for (const [key, value] of corsHeaders(origin)) headers.set(key, value);
  const existingVary = headers.get("Vary");
  headers.set("Vary", existingVary ? `${existingVary}, Origin` : "Origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export function handleMcpCorsOptions(request: Request): Response {
  const origin = request.headers.get("origin");
  if (!isAllowedOrigin(origin)) return new Response(null, { status: 403 });
  const headers = corsHeaders(origin);
  if (origin) headers.set("Vary", "Origin");
  return new Response(null, { status: 204, headers });
}
