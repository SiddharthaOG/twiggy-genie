import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildCartPatchPayload,
  createCartResponseTracker,
  createSerialQueue,
  EMPTY_CART_ERROR,
  nextCartErrorOnReadStart,
  nextCartErrorOnReadSuccess
} from "../components/cart/cart-sync";
import { INITIAL_CANCEL_STATE, reduceCancelState } from "../components/orders/cancel-state";
import { getNextTrapFocusIndex } from "../components/ui/use-modal-drawer";

test("buildCartPatchPayload omits quantity when removing an item to satisfy API schema", () => {
  assert.deepEqual(buildCartPatchPayload("dish-1", 0), { dish_id: "dish-1", mode: "remove" });
  assert.deepEqual(buildCartPatchPayload("dish-1", -2), { dish_id: "dish-1", mode: "remove" });
  assert.deepEqual(buildCartPatchPayload("dish-1", 3), { dish_id: "dish-1", quantity: 3, mode: "set" });
  assert.deepEqual(buildCartPatchPayload("dish-1", 99), { dish_id: "dish-1", quantity: 20, mode: "set" });
});

test("cart response tracker ignores in-flight GET started before a pending PATCH mutation", () => {
  const tracker = createCartResponseTracker();
  const read1 = tracker.startRead();
  // Mutation begins before read1 resolves
  const mut2 = tracker.startMutation();

  // Even BEFORE mut2 finishes, read1 MUST NOT overwrite intended cart state
  assert.equal(tracker.shouldApplyRead(read1), false);
  assert.equal(tracker.getLatestMutationSeq(), mut2);

  // mut2 resolves and applies cleanly
  assert.equal(tracker.shouldApplyMutation(mut2), true);
  // Duplicate application is rejected
  assert.equal(tracker.shouldApplyMutation(mut2), false);

  // A subsequent GET after mut2 applies normally
  const read3 = tracker.startRead();
  assert.equal(tracker.shouldApplyRead(read3), true);
});

test("cart error state keeps unresolved mutation failures visible across background refreshes", () => {
  const mutError = { message: "Item out of stock", source: "mutation" as const };
  assert.deepEqual(nextCartErrorOnReadStart(mutError), mutError);
  assert.deepEqual(nextCartErrorOnReadSuccess(mutError), mutError);

  const readError = { message: "Network timeout", source: "read" as const };
  assert.deepEqual(nextCartErrorOnReadStart(readError), EMPTY_CART_ERROR);
  assert.deepEqual(nextCartErrorOnReadSuccess(readError), EMPTY_CART_ERROR);
});

test("cart response tracker ignores out-of-order older responses", () => {
  const tracker = createCartResponseTracker();
  const req1 = tracker.startRequest();
  const req2 = tracker.startRequest();

  assert.equal(tracker.shouldApply(req2), true);
  assert.equal(tracker.shouldApply(req1), false);
  assert.equal(tracker.shouldApply(req2), false);

  const req3 = tracker.startRequest();
  assert.equal(tracker.shouldApply(req3), true);

  tracker.reset();
  const afterReset = tracker.startRequest();
  assert.equal(tracker.shouldApply(afterReset), true);
});

test("serial queue preserves order across concurrent rapid quantity updates", async () => {
  const queue = createSerialQueue();
  const applied: number[] = [];

  const p1 = queue.enqueue(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
    applied.push(2);
    return 2;
  });
  const p2 = queue.enqueue(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    applied.push(3);
    return 3;
  });
  const p3 = queue.enqueue(async () => {
    applied.push(4);
    return 4;
  });

  const results = await Promise.all([p1, p2, p3]);
  assert.deepEqual(results, [2, 3, 4]);
  assert.deepEqual(applied, [2, 3, 4]);
});

test("serial queue recovers after a failed PATCH update", async () => {
  const queue = createSerialQueue();
  const log: string[] = [];

  const failing = queue.enqueue(async () => {
    log.push("fail-start");
    throw new Error("PATCH failed (500)");
  });

  const recovery = queue.enqueue(async () => {
    log.push("recovery-ok");
    return "ok";
  });

  await assert.rejects(failing, /PATCH failed \(500\)/);
  assert.equal(await recovery, "ok");
  assert.deepEqual(log, ["fail-start", "recovery-ok"]);
});

test("modal drawer focus trap wraps cleanly on Tab and Shift+Tab", () => {
  assert.equal(getNextTrapFocusIndex(0, 0, false), -1);
  assert.equal(getNextTrapFocusIndex(0, 1, false), 0);
  assert.equal(getNextTrapFocusIndex(0, 1, true), 0);

  assert.equal(getNextTrapFocusIndex(0, 3, false), 1);
  assert.equal(getNextTrapFocusIndex(1, 3, false), 2);
  assert.equal(getNextTrapFocusIndex(2, 3, false), 0);
  assert.equal(getNextTrapFocusIndex(-1, 3, false), 0);

  assert.equal(getNextTrapFocusIndex(2, 3, true), 1);
  assert.equal(getNextTrapFocusIndex(1, 3, true), 0);
  assert.equal(getNextTrapFocusIndex(0, 3, true), 2);
  assert.equal(getNextTrapFocusIndex(-1, 3, true), 2);
});

test("order cancellation state machine and API contract enforce confirmation, abort, failure, and retry", async () => {
  // Blocked when order cannot be cancelled
  assert.deepEqual(
    reduceCancelState(INITIAL_CANCEL_STATE, { type: "REQUEST_CONFIRM" }, false),
    INITIAL_CANCEL_STATE
  );

  // Step 1: confirm prompt -> abort sends zero DELETE calls
  const calls: Array<{ url: string; method: string }> = [];
  const originalFetch = globalThis.fetch;
  let attempt = 0;

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? "GET";
    calls.push({ url, method });

    if (method === "DELETE") {
      attempt += 1;
      if (attempt === 1) {
        return new Response(JSON.stringify({ error: { message: "Kitchen busy, please retry" } }), {
          status: 409,
          headers: { "Content-Type": "application/json" }
        });
      }
      return new Response(JSON.stringify({ status: "CANCELLED" }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    return new Response(JSON.stringify({ order_id: "ord_123", status: "CANCELLED", can_cancel: false }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  }) as typeof fetch;

  try {
    let state = reduceCancelState(INITIAL_CANCEL_STATE, { type: "REQUEST_CONFIRM" }, true);
    assert.equal(state.confirming, true);
    state = reduceCancelState(state, { type: "ABORT" }, true);
    assert.equal(calls.length, 0);
    assert.deepEqual(state, INITIAL_CANCEL_STATE);

    // Re-open confirm and submit (first attempt fails 409)
    state = reduceCancelState(state, { type: "REQUEST_CONFIRM" }, true);
    state = reduceCancelState(state, { type: "SUBMIT" }, true);
    assert.equal(state.busy, true);
    // Duplicate submit while busy is ignored
    assert.equal(reduceCancelState(state, { type: "SUBMIT" }, true), state);

    const failRes = await fetch("/api/orders/ord_123", { method: "DELETE" });
    assert.equal(failRes.ok, false);
    const failBody = await failRes.json() as { error: { message: string } };
    state = reduceCancelState(state, { type: "FAIL", message: failBody.error.message }, true);
    assert.equal(state.confirming, true);
    assert.equal(state.busy, false);
    assert.equal(state.error, "Kitchen busy, please retry");

    // Retry succeeds and refreshes order state
    state = reduceCancelState(state, { type: "SUBMIT" }, true);
    const okRes = await fetch("/api/orders/ord_123", { method: "DELETE" });
    assert.equal(okRes.ok, true);
    state = reduceCancelState(state, { type: "SUCCESS" }, true);
    assert.deepEqual(state, INITIAL_CANCEL_STATE);

    const refreshRes = await fetch("/api/orders/ord_123");
    const updated = await refreshRes.json() as { status: string; can_cancel: boolean };
    assert.equal(updated.status, "CANCELLED");
    assert.equal(updated.can_cancel, false);
    assert.equal(calls.filter((c) => c.method === "DELETE").length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("marketing page contains no raw hardcoded hex colors", () => {
  const filePath = path.join(process.cwd(), "app", "(marketing)", "page.tsx");
  const source = fs.readFileSync(filePath, "utf8");
  const hexMatches = source.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
  assert.deepEqual(hexMatches, [], `Unexpected raw hex colors in marketing page: ${hexMatches.join(", ")}`);
});
