import { createMCPClient } from "@ai-sdk/mcp";
import { mintShortLivedMcpToken } from "../auth/bearer";

export async function createGenieMcpClient(userId: string, conversationId: string) {
  const appUrl = process.env.APP_URL ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined);
  if (!appUrl) throw new Error("APP_URL or VERCEL_URL must identify the deployed or local Next.js origin.");
  const token = await mintShortLivedMcpToken(userId, 5 * 60, conversationId);
  const url = new URL("/mcp", appUrl).toString();
  const client = await createMCPClient({
    transport: {
      type: "http", url, headers: { Authorization: "Bearer " + token },
      redirect: "error", terminateSessionOnClose: true
    },
    protocolVersionDiscovery: true,
    onUncaughtError: (error) => console.error("Genie MCP client error:", error)
  });
  const allTools = await client.tools();
  // Preserve all eight MCP tools for external clients; Genie uses a smaller toolset.
  const { place_order: _serverOnlyPlaceOrder, view_cart: _serverOnlyViewCart, ...modelTools } = allTools;
  return { client, tools: modelTools, token, url };
}
