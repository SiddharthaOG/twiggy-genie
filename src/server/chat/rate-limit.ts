import { sql } from "drizzle-orm";
import { getDb } from "../db/client";
import { chatRateLimits } from "../db/schema";

export type ChatRateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
};

/**
 * Build the typed timestamp comparison used by the atomic upsert.
 * Keeping the Date bound to the timestamp column prevents Drizzle from
 * serializing it as an untyped text value in the CASE expression.
 */
export function buildRateLimitRequestCountExpression(windowStart: Date) {
  return sql`CASE WHEN ${chatRateLimits.windowStart} = ${sql.param(windowStart, chatRateLimits.windowStart)} THEN ${chatRateLimits.requestCount} + 1 ELSE 1 END`;
}

/**
 * Atomic per-user fixed-window limiter backed by Postgres.
 * One row per user is retained; a new minute resets the counter.
 */
export async function consumeChatRateLimit(
  userId: string,
  now = new Date(),
  configuredLimit = Number(process.env.CHAT_RATE_LIMIT_PER_MINUTE ?? 12)
): Promise<ChatRateLimitResult> {
  const limit = Number.isInteger(configuredLimit) && configuredLimit > 0
    ? Math.min(configuredLimit, 120)
    : 12;
  const windowStart = new Date(Math.floor(now.getTime() / 60_000) * 60_000);
  const nextWindow = new Date(windowStart.getTime() + 60_000);

  const [row] = await getDb().insert(chatRateLimits).values({
    userId,
    windowStart,
    requestCount: 1,
    updatedAt: now
  }).onConflictDoUpdate({
    target: chatRateLimits.userId,
    set: {
      windowStart,
      requestCount: buildRateLimitRequestCountExpression(windowStart),
      updatedAt: now
    }
  }).returning({ requestCount: chatRateLimits.requestCount });

  const count = Number(row?.requestCount ?? limit + 1);
  return {
    allowed: count <= limit,
    limit,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds: Math.max(1, Math.ceil((nextWindow.getTime() - now.getTime()) / 1000))
  };
}
