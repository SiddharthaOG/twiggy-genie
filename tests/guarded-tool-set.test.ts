import test from "node:test";
import assert from "node:assert/strict";
import { wrapToolExecutors } from "../src/server/chat/guarded-tool-set";
import {
  buildAcknowledgementWarning,
  confirmationStateForAcknowledgements
} from "../src/server/chat/server-guardrails";

test("a handled tool result stops the current agent turn and blocks later queued tool mutations", async () => {
  let cartMutations = 0;
  let otherToolCalls = 0;
  const wrapped = wrapToolExecutors({
    add_to_cart: {
      execute: async () => {
        cartMutations += 1;
        return { isError: true, structuredContent: { error: { code: "ALLERGEN_CONFLICT" } } };
      }
    },
    view_cart: {
      execute: async () => {
        otherToolCalls += 1;
        return { structuredContent: { cart: { items: [] } } };
      }
    }
  }, async (name, _args, result) => {
    const payload = result as { isError?: boolean; structuredContent?: { error?: { code?: string } } };
    return name === "add_to_cart" && payload.isError === true
      && payload.structuredContent?.error?.code === "ALLERGEN_CONFLICT";
  });

  const first = await wrapped.tools.add_to_cart.execute?.();
  assert.equal((first as { isError?: boolean }).isError, true);
  assert.equal(wrapped.isHandled(), true);
  assert.equal(wrapped.shouldStop([{ toolResults: [{ toolName: "add_to_cart" }] }]), true);

  const blocked = await wrapped.tools.view_cart.execute?.();
  assert.equal((blocked as { isError?: boolean }).isError, true);
  assert.equal(cartMutations, 1);
  assert.equal(otherToolCalls, 0);
});

test("normal positive-path tool results do not stop the model loop", async () => {
  const wrapped = wrapToolExecutors({
    search_restaurants: {
      execute: async () => ({ structuredContent: { restaurants: [] } })
    }
  }, async () => false);

  await wrapped.tools.search_restaurants.execute?.();
  assert.equal(wrapped.isHandled(), false);
  assert.equal(wrapped.shouldStop([{ toolResults: [{ toolName: "search_restaurants" }] }]), false);
});
