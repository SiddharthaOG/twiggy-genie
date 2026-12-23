import assert from "node:assert/strict";
import test from "node:test";
import { withDbConnectionRetry } from "../src/server/db/retry";

test("retries a transient EACCES connection failure with bounded attempts", async () => {
  let calls = 0;
  const result = await withDbConnectionRetry(async () => {
    calls += 1;
    if (calls === 1) throw Object.assign(new Error("socket access denied"), { code: "EACCES" });
    return "ok";
  });
  assert.equal(result, "ok");
  assert.equal(calls, 2);
});

test("does not retry non-connection errors", async () => {
  let calls = 0;
  await assert.rejects(() => withDbConnectionRetry(async () => {
    calls += 1;
    throw Object.assign(new Error("constraint violation"), { code: "23505" });
  }));
  assert.equal(calls, 1);
});

test("does not retry after the configured attempt ceiling", async () => {
  let calls = 0;
  await assert.rejects(() => withDbConnectionRetry(async () => {
    calls += 1;
    throw Object.assign(new Error("socket access denied"), { code: "EACCES" });
  }, 2));
  assert.equal(calls, 2);
});
