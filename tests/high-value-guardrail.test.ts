import test from "node:test";
import assert from "node:assert/strict";
import { wrapToolExecutors } from "../src/server/chat/guarded-tool-set";
import { buildAcknowledgementWarning, confirmationStateForAcknowledgements } from "../src/server/chat/server-guardrails";

test("a high-value preview emits a server-owned warning and blocks the next model tool step", async () => {
  let warning = "";
  let placeOrderToolCalls = 0;
  let pendingState = "IDLE";
  const wrapped = wrapToolExecutors({
    preview_order: {
      execute: async () => ({
        structuredContent: {
          total: 2470,
          acknowledgements_required: ["ABOVE_2000", "OVER_DEFAULT_BUDGET"]
        }
      })
    },
    add_to_cart: {
      execute: async () => {
        placeOrderToolCalls += 1;
        return { structuredContent: { ok: true } };
      }
    }
  }, async (name, _args, result) => {
    if (name !== "preview_order") return false;
    const payload = result as { structuredContent?: { total?: number; acknowledgements_required?: string[] } };
    const acknowledgements = payload.structuredContent?.acknowledgements_required ?? [];
    pendingState = confirmationStateForAcknowledgements(acknowledgements);
    if (pendingState !== "AWAITING_HIGH_VALUE") return false;
    warning = buildAcknowledgementWarning(acknowledgements, payload.structuredContent?.total);
    return true;
  });

  await wrapped.tools.preview_order.execute?.();
  assert.equal(pendingState, "AWAITING_HIGH_VALUE");
  assert.match(warning, /₹2,470.*above ₹2,000/);
  assert.match(warning, /saved default budget/);
  assert.equal(wrapped.shouldStop([{ toolResults: [{ toolName: "preview_order" }] }]), true);
  const blocked = await wrapped.tools.add_to_cart.execute?.();
  assert.equal((blocked as { isError?: boolean }).isError, true);
  assert.equal(placeOrderToolCalls, 0);
});
