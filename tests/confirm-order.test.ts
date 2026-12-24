import assert from "node:assert/strict";
import test from "node:test";
import { requestOrderConfirmation } from "../components/chat/confirm-order";

test("Confirm action posts to the guarded confirmation route for the active conversation", async () => {
  let requestedUrl = "";
  let requestedInit: RequestInit | undefined;
  const fakeFetch: typeof fetch = async (input, init) => {
    requestedUrl = String(input);
    requestedInit = init;
    return new Response(JSON.stringify({ status: "placed", orderId: "order-test-1" }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };

  const result = await requestOrderConfirmation("conversation-test-1", true, fakeFetch);

  assert.equal(requestedUrl, "/api/chat/confirm");
  assert.equal(requestedInit?.method, "POST");
  assert.equal((requestedInit?.headers as Record<string, string>)["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(String(requestedInit?.body)), {
    conversationId: "conversation-test-1",
    confirmHighValue: true
  });
  assert.equal(result.ok, true);
  assert.equal(result.body.status, "placed");
  assert.equal(result.body.orderId, "order-test-1");
});

test("browser request cannot supply or override the server-owned confirmation ID", async () => {
  let body: Record<string, unknown> = {};
  const fakeFetch: typeof fetch = async (_input, init) => {
    body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(JSON.stringify({ status: "reconfirm_required" }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };

  const result = await requestOrderConfirmation("conversation-test-2", false, fakeFetch);

  assert.equal(body.confirmation_id, undefined);
  assert.equal(body.confirmationId, undefined);
  assert.deepEqual(body, { conversationId: "conversation-test-2", confirmHighValue: false });
  assert.equal(result.body.status, "reconfirm_required");
});
