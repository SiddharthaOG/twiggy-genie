import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { registerTwiggyTools } from "@/src/server/mcp/register-tools";
import { verifyMcpBearer } from "@/src/server/mcp/auth";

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

export const GET = authenticatedHandler;
export const POST = authenticatedHandler;
