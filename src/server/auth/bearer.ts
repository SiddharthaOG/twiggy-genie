import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "../db/client";
import { apiTokens } from "../db/schema";
import { createOpaqueToken, hashOpaqueToken } from "./tokens";

export class AuthError extends Error {
  readonly code = "UNAUTHORIZED";
  constructor(message = "A valid bearer token is required.") {
    super(message);
    this.name = "AuthError";
  }
}

export async function resolveUserIdFromToken(rawToken: string): Promise<string> {
  if (!rawToken || rawToken.length < 20 || rawToken.length > 256) throw new AuthError();
  const tokenHash = hashOpaqueToken(rawToken);
  const [token] = await getDb().select({ userId: apiTokens.userId }).from(apiTokens).where(and(
    eq(apiTokens.tokenHash, tokenHash), gt(apiTokens.expiresAt, new Date()), isNull(apiTokens.revokedAt)
  )).limit(1);
  if (!token) throw new AuthError();
  return token.userId;
}

export async function requireUserFromBearer(request: Request): Promise<string> {
  const match = request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i);
  if (!match) throw new AuthError();
  return resolveUserIdFromToken(match[1]);
}

export async function mintShortLivedMcpToken(userId: string, ttlSeconds = 300, conversationId?: string): Promise<string> {
  const token = createOpaqueToken();
  await getDb().insert(apiTokens).values({
    userId, tokenHash: hashOpaqueToken(token),
    label: conversationId ? `genie:${conversationId}` : "genie-short-lived",
    expiresAt: new Date(Date.now() + ttlSeconds * 1000)
  });
  return token;
}
