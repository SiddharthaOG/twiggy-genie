import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createCartResponseTracker, createSerialQueue } from "../components/cart/cart-sync";
import { INITIAL_CANCEL_STATE, reduceCancelState } from "../components/orders/cancel-state";
import { getNextTrapFocusIndex } from "../components/ui/use-modal-drawer";

test("cart response tracker ignores out-of-order older responses", () => {
  const tracker = createCartResponseTracker();
  const req1 = tracker.startRequest();
  const req2 = tracker.startRequest();

  assert.equal(tracker.shouldApply(req2), true);
  assert.equal(tracker.shouldApply(req1), false);
  // Duplicate application of the same response is also ignored.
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

  // Tab forward through 3 elements
  assert.equal(getNextTrapFocusIndex(0, 3, false), 1);
  assert.equal(getNextTrapFocusIndex(1, 3, false), 2);
  assert.equal(getNextTrapFocusIndex(2, 3, false), 0);
  assert.equal(getNextTrapFocusIndex(-1, 3, false), 0);

  // Shift+Tab backward through 3 elements
  assert.equal(getNextTrapFocusIndex(2, 3, true), 1);
  assert.equal(getNextTrapFocusIndex(1, 3, true), 0);
  assert.equal(getNextTrapFocusIndex(0, 3, true), 2);
  assert.equal(getNextTrapFocusIndex(-1, 3, true), 2);
});

test("order cancellation state machine enforces confirmation, abort, duplicate guard, and failure recovery", () => {
  // Blocked when order cannot be cancelled
  assert.deepEqual(
    reduceCancelState(INITIAL_CANCEL_STATE, { type: "REQUEST_CONFIRM" }, false),
    INITIAL_CANCEL_STATE
  );

  // Step 1: request confirmation
  const confirming = reduceCancelState(INITIAL_CANCEL_STATE, { type: "REQUEST_CONFIRM" }, true);
  assert.equal(confirming.confirming, true);
  assert.equal(confirming.busy, false);

  // Abort returns cleanly to initial state
  const aborted = reduceCancelState(confirming, { type: "ABORT" }, true);
  assert.deepEqual(aborted, INITIAL_CANCEL_STATE);

  // Cannot submit without confirmation
  assert.deepEqual(
    reduceCancelState(INITIAL_CANCEL_STATE, { type: "SUBMIT" }, true),
    INITIAL_CANCEL_STATE
  );

  // Step 2: submit locks busy state and blocks abort / duplicate submit
  const submitting = reduceCancelState(confirming, { type: "SUBMIT" }, true);
  assert.equal(submitting.busy, true);
  assert.equal(reduceCancelState(submitting, { type: "ABORT" }, true).busy, true);
  assert.equal(reduceCancelState(submitting, { type: "SUBMIT" }, true), submitting);

  // Failed DELETE preserves confirmation with recoverable error
  const failed = reduceCancelState(submitting, { type: "FAIL", message: "Order already preparing" }, true);
  assert.equal(failed.confirming, true);
  assert.equal(failed.busy, false);
  assert.equal(failed.error, "Order already preparing");

  // Retry succeeds and resets state
  const retried = reduceCancelState(failed, { type: "SUBMIT" }, true);
  assert.equal(retried.busy, true);
  assert.deepEqual(reduceCancelState(retried, { type: "SUCCESS" }, true), INITIAL_CANCEL_STATE);
});

test("marketing page contains no raw hardcoded hex colors", () => {
  const filePath = path.join(process.cwd(), "app", "(marketing)", "page.tsx");
  const source = fs.readFileSync(filePath, "utf8");
  const hexMatches = source.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
  assert.deepEqual(hexMatches, [], `Unexpected raw hex colors in marketing page: ${hexMatches.join(", ")}`);
});
