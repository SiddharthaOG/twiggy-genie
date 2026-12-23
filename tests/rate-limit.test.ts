import assert from "node:assert/strict";
import test from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import { buildRateLimitRequestCountExpression } from "../src/server/chat/rate-limit";

test("rate-limit upsert binds the fixed-window timestamp as a typed PostgreSQL parameter", () => {
  const windowStart = new Date("2026-12-22T10:15:00.000Z");
  const query = new PgDialect().sqlToQuery(buildRateLimitRequestCountExpression(windowStart));

  assert.match(query.sql, /CASE WHEN "chat_rate_limits"\."window_start" = \$1 THEN "chat_rate_limits"\."request_count" \+ 1 ELSE 1 END/);
  assert.deepEqual(query.params, [windowStart.toISOString()]);
});
