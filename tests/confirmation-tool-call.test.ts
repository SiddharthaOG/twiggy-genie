import assert from "node:assert/strict";
import test from "node:test";
import { buildPlaceOrderToolCall } from "../src/server/chat/confirmation-tool-call";

test("server confirmation maps the owned pending ID into the place_order tool call", () => {
  assert.deepEqual(
    buildPlaceOrderToolCall({
      pendingConfirmationId: "confirmation-server-owned-1",
      pendingRequiresHighValue: true
    }, true),
    {
      name: "place_order",
      arguments: {
        confirmation_id: "confirmation-server-owned-1",
        confirm_high_value: true
      }
    }
  );
});

test("normal-value orders never receive a high-value acknowledgement flag", () => {
  assert.deepEqual(
    buildPlaceOrderToolCall({
      pendingConfirmationId: "confirmation-server-owned-2",
      pendingRequiresHighValue: false
    }, true),
    {
      name: "place_order",
      arguments: {
        confirmation_id: "confirmation-server-owned-2",
        confirm_high_value: false
      }
    }
  );
});
