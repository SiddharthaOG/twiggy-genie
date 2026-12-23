import assert from "node:assert/strict";
import test from "node:test";
import { completedCartToolKey } from "../components/chat/cart-tool-invalidation";

test("dynamic cart tools are ignored until output-available", () => {
  const inputStreaming = {
    type: "dynamic-tool",
    toolName: "add_to_cart",
    toolCallId: "call-123",
    state: "input-streaming"
  };
  const inputAvailable = { ...inputStreaming, state: "input-available" };
  assert.equal(completedCartToolKey(inputStreaming, "message-1"), null);
  assert.equal(completedCartToolKey(inputAvailable, "message-1"), null);
  assert.equal(
    completedCartToolKey({ ...inputStreaming, state: "output-available" }, "message-1"),
    "call-123"
  );
});

test("completed static cart tools use the tool invocation ID when available", () => {
  assert.equal(
    completedCartToolKey({
      type: "tool-add_to_cart",
      toolCallId: "static-call",
      state: "output-available"
    }, "message-2"),
    "static-call"
  );
});

test("non-cart tools do not trigger cart invalidation", () => {
  assert.equal(
    completedCartToolKey({
      type: "dynamic-tool",
      toolName: "search_restaurants",
      toolCallId: "search-1",
      state: "output-available"
    }, "message-3"),
    null
  );
});

test("completed cart tools fall back to a stable message key", () => {
  assert.equal(
    completedCartToolKey({
      type: "dynamic-tool",
      toolName: "view_cart",
      state: "output-available"
    }, "message-4"),
    "message-4:view_cart:dynamic-tool"
  );
});
