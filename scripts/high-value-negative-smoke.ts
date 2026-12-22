import { config } from "dotenv";
config({ path: [".env.local", ".env"] });
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createGenieMcpClient } from "../src/server/chat/mcp-client";

const app = process.env.APP_URL ?? "http://127.0.0.1:3000";
async function main() {
  const email = `high-value-negative-${randomUUID()}@twiggy.local`;
  const signup = await fetch(new URL("/api/auth/signup", app), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "High Value Negative Test", email, password: `Twiggy!${randomUUID()}`, city: "Hyderabad", diet: "veg", allergens: [], budget: 500 })
  });
  assert.equal(signup.status, 201, await signup.clone().text());
  const user = await signup.json() as { user: { id: string } };
  const cookie = signup.headers.get("set-cookie")!.split(";")[0];
  const sessionResponse = await fetch(new URL("/api/chat/session", app), { method: "POST", headers: { Cookie: cookie } });
  assert.equal(sessionResponse.status, 200, await sessionResponse.clone().text());
  const session = await sessionResponse.json() as { conversationId: string };
  const connection = await createGenieMcpClient(user.user.id, session.conversationId);
  let preview: any;
  let first: any;
  try {
    const add = await connection.client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0380", quantity: 5, mode: "add", constraints: { diet: "veg", exclude_allergens: [] } } });
    assert.equal(add.isError, false, JSON.stringify(add));
    const result = await connection.client.callTool({ name: "preview_order", arguments: { constraints: {} } }) as any;
    assert.equal(result.isError, false, JSON.stringify(result));
    preview = result.structuredContent ?? JSON.parse(result.content?.find((x: any) => x.type === "text")?.text ?? "{}");
    assert.equal(preview.total, 2470);
    assert.ok(preview.acknowledgements_required.includes("ABOVE_2000"));
    assert.ok(preview.acknowledgements_required.includes("OVER_DEFAULT_BUDGET"));
    const attempt = await connection.client.callTool({ name: "place_order", arguments: { confirmation_id: preview.confirmation_id, confirm_high_value: true } });
    first = { isError: attempt.isError, structuredContent: attempt.structuredContent, content: attempt.content };
    assert.equal(attempt.isError, true);
    assert.ok(JSON.stringify(first).includes("BUDGET_RECONFIRM_REQUIRED"));
  } finally { await connection.client.close(); }
  const no = await fetch(new URL("/api/chat", app), {
    method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ conversationId: session.conversationId, messages: [{ id: randomUUID(), role: "user", parts: [{ type: "text", text: "no" }] }] })
  });
  assert.equal(no.status, 200, await no.clone().text());
  const sessionAfter = await fetch(new URL("/api/chat/session?id=" + encodeURIComponent(session.conversationId), app), { headers: { Cookie: cookie } }).then(r => r.json());
  const cartAfter = await fetch(new URL("/api/cart", app), { headers: { Cookie: cookie } }).then(r => r.json());
  const ordersAfter = await fetch(new URL("/api/orders", app), { headers: { Cookie: cookie } }).then(r => r.json());
  assert.equal(sessionAfter.state, "IDLE");
  assert.equal(sessionAfter.pendingRequiresHighValue, false);
  assert.equal(cartAfter.cart.total, 2470);
  assert.equal(ordersAfter.orders.length, 0);
  console.log(JSON.stringify({ email, userId: user.user.id, conversationId: session.conversationId, confirmationId: preview.confirmation_id, total: preview.total, acknowledgements: preview.acknowledgements_required, firstPlacement: first, negativeResponseStatus: no.status, stateAfterNo: sessionAfter.state, pendingRequiresHighValueAfterNo: sessionAfter.pendingRequiresHighValue, cartTotalAfterNo: cartAfter.cart.total, ordersAfterNo: ordersAfter.orders.length }, null, 2));
}
main().catch(e => { console.error("NEGATIVE_PATH_FAILED", e); process.exitCode = 1; });
