import { createMCPClient } from "@ai-sdk/mcp";
import { mintShortLivedMcpToken } from "../auth/bearer";

export class McpClientConfigError extends Error {
  public readonly code = "MCP_PREVIEW_BYPASS_MISSING";
  constructor(message: string) {
    super(message);
    this.name = "McpClientConfigError";
  }
}

export function resolveInternalMcpTarget(env: NodeJS.ProcessEnv = process.env): {
  appUrl: string;
  url: string;
  isVercelPreview: boolean;
  isVercelDeployment: boolean;
} {
  const isVercelPreview = env.VERCEL_ENV === "preview" && Boolean(env.VERCEL_URL);
  const isVercelDeployment = Boolean(env.VERCEL_ENV && env.VERCEL_URL);
  const appUrl = isVercelPreview
    ? `https://${env.VERCEL_URL}`
    : (env.APP_URL ?? (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : undefined));
  if (!appUrl) {
    throw new Error("APP_URL or VERCEL_URL must identify the deployed or local Next.js origin.");
  }
  return {
    appUrl,
    url: new URL("/mcp", appUrl).toString(),
    isVercelPreview,
    isVercelDeployment
  };
}

export function buildInternalMcpHeaders(
  token: string,
  env: NodeJS.ProcessEnv = process.env
): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: "Bearer " + token
  };
  const { isVercelDeployment } = resolveInternalMcpTarget(env);
  if (isVercelDeployment) {
    const bypassSecret = env.VERCEL_AUTOMATION_BYPASS_SECRET;
    if (!bypassSecret) {
      throw new McpClientConfigError(
        "VERCEL_AUTOMATION_BYPASS_SECRET is required for internal Vercel MCP requests."
      );
    }
    headers["x-vercel-protection-bypass"] = bypassSecret;
  }
  return headers;
}

export async function createGenieMcpClient(userId: string, conversationId: string) {
  const { url } = resolveInternalMcpTarget();
  const token = await mintShortLivedMcpToken(userId, 5 * 60, conversationId);
  const headers = buildInternalMcpHeaders(token);
  const client = await createMCPClient({
    transport: {
      type: "http",
      url,
      headers,
      redirect: "error",
      terminateSessionOnClose: true
    },
    protocolVersionDiscovery: true,
    onUncaughtError: (error) => console.error("Genie MCP client error:", error)
  });
  const allTools = await client.tools();
  // Preserve all eight MCP tools for external clients; Genie uses a smaller toolset.
  const { place_order: _serverOnlyPlaceOrder, view_cart: _serverOnlyViewCart, ...modelTools } = allTools;
  return { client, tools: modelTools, token, url };
}
