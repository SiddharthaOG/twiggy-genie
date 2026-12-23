import { config } from "dotenv";
config({ path: [".env.local", ".env"] });
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb, getSqlClient } from "../src/server/db/client";
import { confirmations, users } from "../src/server/db/schema";
import { createGenieMcpClient } from "../src/server/chat/mcp-client";

const app = process.env.APP_URL ?? "http://127.0.0.1:3000";
const createdUserIds: string[] = [];
async function main() {
  const email = `high-value-positive-${randomUUID()}@twiggy.local`;
  const signup = await fetch(new URL("/api/auth/signup", app), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "High Value Positive Test", email, password: `Twiggy!${randomUUID()}`, city: "Hyderabad", diet: "veg", allergens: [], budget: 500 })
  });
  assert.equal(signup.status, 201, await signup.clone().text());
  const user = await signup.json() as { user: { id: string } };
  createdUserIds.push(user.user.id);
  const cookie = signup.headers.get("set-cookie")!.split(";")[0];
  const sessionResponse = await fetch(new URL("/api/chat/session", app), { method: "POST", headers: { Cookie: cookie } });
  assert.equal(sessionResponse.status, 200, await sessionResponse.clone().text());
  const session = await sessionResponse.json() as { conversationId: string };
  const connection = await createGenieMcpClient(user.user.id, session.conversationId);
  let addResult: any;
  let tracking: any;
  let cancellation: any;
  try {
    const add = await connection.client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0380", quantity: 5, mode: "add", constraints: { diet: "veg", exclude_allergens: [] } } });
    assert.equal(add.isError, false, JSON.stringify(add));
    addResult = add.structuredContent ?? add.content;
  } finally { await connection.client.close(); }

  const previewResponse = await fetch(new URL("/api/cart/preview", app), { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ conversationId: session.conversationId }) });
  assert.equal(previewResponse.status, 200, await previewResponse.clone().text());
  const preview = await previewResponse.json() as any;
  assert.equal(preview.total, 2470);
  assert.ok(preview.acknowledgements_required.includes("ABOVE_2000"));
  assert.ok(preview.acknowledgements_required.includes("OVER_DEFAULT_BUDGET"));

  async function say(text: string) {
    const response = await fetch(new URL("/api/chat", app), {
      method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({ conversationId: session.conversationId, messages: [{ id: randomUUID(), role: "user", parts: [{ type: "text", text }] }] })
    });
    assert.equal(response.status, 200, await response.clone().text());
    return response.text();
  }
  const firstYes = await say("yes");
  const afterFirst = await fetch(new URL("/api/chat/session?id=" + encodeURIComponent(session.conversationId), app), { headers: { Cookie: cookie } }).then(r => r.json());
  const ordersAfterFirst = await fetch(new URL("/api/orders", app), { headers: { Cookie: cookie } }).then(r => r.json());
  assert.equal(afterFirst.state, "AWAITING_HIGH_VALUE");
  assert.equal(ordersAfterFirst.orders.length, 0);
  assert.ok(firstYes.includes("one more acknowledgement"));

  const secondYes = await say("yes");
  const afterSecond = await fetch(new URL("/api/chat/session?id=" + encodeURIComponent(session.conversationId), app), { headers: { Cookie: cookie } }).then(r => r.json());
  const ordersAfterSecond = await fetch(new URL("/api/orders", app), { headers: { Cookie: cookie } }).then(r => r.json());
  assert.equal(afterSecond.state, "IDLE");
  assert.equal(ordersAfterSecond.orders.length, 1);
  const orderId = ordersAfterSecond.orders[0].id;

  const lifecycle = await createGenieMcpClient(user.user.id, session.conversationId);
  try {
    const track = await lifecycle.client.callTool({ name: "track_order", arguments: { order_id: orderId } }) as any;
    tracking = track.structuredContent ?? JSON.parse(track.content?.find((x: any) => x.type === "text")?.text ?? "{}");
    assert.ok(["PLACED", "ACCEPTED", "PREPARING"].includes(tracking.status));
    const cancel = await lifecycle.client.callTool({ name: "cancel_order", arguments: { order_id: orderId } }) as any;
    cancellation = cancel.structuredContent ?? JSON.parse(cancel.content?.find((x: any) => x.type === "text")?.text ?? "{}");
    assert.equal(cancellation.status, "CANCELLED");
  } finally { await lifecycle.client.close(); }

  const [confirmationState] = await getDb().select({
    usedAt: confirmations.usedAt,
    reconfirmPromptedAt: confirmations.reconfirmPromptedAt
  }).from(confirmations).where(eq(confirmations.userId, user.user.id))
    .orderBy(desc(confirmations.createdAt)).limit(1);
  assert.ok(confirmationState?.reconfirmPromptedAt, "Successful high-value confirmation must record reconfirm_prompted_at.");
  assert.ok(confirmationState?.usedAt, "Successful placement must consume the confirmation and set used_at.");
  console.log("CONFIRMATION_DB_STATE", JSON.stringify({
    reconfirm_prompted_at: Boolean(confirmationState?.reconfirmPromptedAt),
    used_at: Boolean(confirmationState?.usedAt)
  }));

  console.log(JSON.stringify({ email, userId: user.user.id, conversationId: session.conversationId, confirmationId: preview.confirmation_id, total: preview.total, acknowledgements: preview.acknowledgements_required, firstYesResponse: firstYes, stateAfterFirstYes: afterFirst.state, ordersAfterFirstYes: ordersAfterFirst.orders.length, secondYesResponse: secondYes, stateAfterSecondYes: afterSecond.state, orderId, tracking, cancellation }, null, 2));
}
main().catch(e => { console.error("POSITIVE_PATH_FAILED", e); process.exitCode = 1; }).finally(async () => {
  if (!createdUserIds.length) return;
  try {
    await getDb().delete(users).where(inArray(users.id, createdUserIds));
    await getSqlClient().end({ timeout: 5 });
    console.error("SMOKE_CLEANUP: removed " + createdUserIds.length + " synthetic account(s).");
  } catch (error) {
    console.error("SMOKE_CLEANUP_FAILED:", error instanceof Error ? error.message : "unknown");
    process.exitCode = 1;
  }
});
