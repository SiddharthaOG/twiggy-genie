import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { registerTwiggyTools } from "@/src/server/mcp/register-tools";
import { verifyMcpBearer } from "@/src/server/mcp/auth";
import { applyMcpCors, handleMcpCorsOptions } from "@/src/server/mcp/cors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const mcpHandler = createMcpHandler(registerTwiggyTools, {
  serverInfo: { name: "twiggy-genie", version: "0.1.0" },
  maxSubscriptions: 0,
  verboseLogs: process.env.NODE_ENV !== "production"
});

const authenticatedHandler = withMcpAuth(mcpHandler, verifyMcpBearer, {
  required: true
});

async function handleMcpRequest(request: Request): Promise<Response> {
  const response = await authenticatedHandler(request);
  return applyMcpCors(request, response);
}

export const GET = handleMcpRequest;
export const POST = handleMcpRequest;
export const OPTIONS = handleMcpCorsOptions;
