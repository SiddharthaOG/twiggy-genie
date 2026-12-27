import assert from "node:assert/strict";
import test from "node:test";
import {
  combineConversationConstraints,
  extractRequestConstraints,
  injectConstraints,
  injectServerConstraintsIntoArgs,
  mergeRequestConstraints,
  requestConstraintsForFollowUp
} from "../src/server/chat/request-constraints";
import type { EffectiveConstraints } from "../src/server/db/schema";

const persisted: EffectiveConstraints = {
  diet: "veg",
  exclude_allergens: ["peanut"],
  max_total: 500,
  max_eta_minutes: 40
};

test("extracts request-only restrictions without promoting Jain preference to profile diet", () => {
  assert.deepEqual(extractRequestConstraints({
    max_total: 450, max_eta_minutes: 25, max_dish_price: 300,
    jain_only: true, spice_preference: "spicy", open_now: true
  }), {
    max_total: 450, max_eta_minutes: 25, max_dish_price: 300,
    jain_only: true, spice_preference: "spicy", open_now: true
  });
});

test("server request limits win over model attempts to relax them", () => {
  assert.deepEqual(mergeRequestConstraints(
    { max_total: 400, max_eta_minutes: 25, max_dish_price: 300, jain_only: true, spice_preference: "spicy", open_now: true },
    { max_total: 900, max_eta_minutes: 60, max_dish_price: 800, jain_only: false, spice_preference: "mild", open_now: false }
  ), {
    max_total: 400, max_eta_minutes: 25, max_dish_price: 300,
    jain_only: true, spice_preference: "spicy", open_now: true
  });
});

test("independent turns drop previous request limits but preserve profile diet and allergens", () => {
  const result = combineConversationConstraints(
    { diet: "veg", allergens: ["peanut"] },
    { diet: "veg", exclude_allergens: ["peanut"], max_total: 300, max_eta_minutes: 20 },
    {}, { clarification: null }
  );
  assert.deepEqual(result, { diet: "veg", exclude_allergens: ["peanut"] });
});

test("relevant typed clarification retains order-total and ETA limits", () => {
  const result = combineConversationConstraints(
    { diet: "veg", allergens: ["peanut"] },
    { max_total: 300, max_eta_minutes: 20 },
    {}, { clarification: { type: "cuisine_dish", prompt: "Which cuisine?" } }
  );
  assert.equal(result.max_total, 300);
  assert.equal(result.max_eta_minutes, 20);
});

test("explicit new order-total and ETA values replace previous values", () => {
  const result = combineConversationConstraints(
    { diet: "veg", allergens: ["peanut"] },
    { max_total: 300, max_eta_minutes: 20 },
    { max_total: 500, max_eta_minutes: 35 },
    { clarification: { type: "budget", prompt: "What is your budget?" } }
  );
  assert.equal(result.max_total, 500);
  assert.equal(result.max_eta_minutes, 35);
});

test("server injection protects limits and preferences across search, menu, cart and preview", () => {
  const request = {
    max_total: 400, max_eta_minutes: 25, max_dish_price: 300,
    jain_only: true, spice_preference: "spicy" as const, open_now: true
  };
  for (const toolName of ["search_restaurants", "get_menu", "add_to_cart", "preview_order"]) {
    const result = injectServerConstraintsIntoArgs(toolName, {
      max_dish_price: 900, max_eta_minutes: 80, spice_preference: "mild", open_now: false,
      veg_only: false,
      constraints: {
        diet: "nonveg", exclude_allergens: [], max_total: 2000, max_eta_minutes: 80,
        max_dish_price: 900, jain_only: false, spice_preference: "mild", open_now: false
      }
    }, persisted, request);
    const c = result.constraints as Record<string, unknown>;
    assert.equal(c.diet, "veg", toolName);
    assert.deepEqual(c.exclude_allergens, ["peanut"], toolName);
    assert.equal(c.max_total, 400, toolName);
    assert.equal(c.max_eta_minutes, 25, toolName);
    assert.equal(c.max_dish_price, 300, toolName);
    assert.equal(c.jain_only, true, toolName);
    assert.equal(c.spice_preference, "spicy", toolName);
    assert.equal(c.open_now, true, toolName);
    if (toolName === "search_restaurants") {
      assert.equal(result.max_dish_price, 300);
      assert.equal(result.max_eta_minutes, 25);
      assert.equal(result.spice_preference, "spicy");
      assert.equal(result.open_now, true);
      assert.equal(result.veg_only, true);
    }
  }
});

test("model cannot force open_now when the user did not request it", () => {
  const result = injectServerConstraintsIntoArgs("search_restaurants", {
    open_now: true, constraints: { open_now: true }
  }, persisted, {});
  assert.equal("open_now" in result, false);
  assert.equal("open_now" in (result.constraints as Record<string, unknown>), false);
});

test("tool wrappers inject server-owned constraints before execution", async () => {
  const source = { search_restaurants: { execute: async (args: Record<string, unknown>) => args } };
  const wrapped = injectConstraints(source, persisted, { max_dish_price: 250, jain_only: true });
  const result = await wrapped.search_restaurants.execute({ max_dish_price: 999, constraints: {} });
  const c = result.constraints as Record<string, unknown>;
  assert.equal(result.max_dish_price, 250);
  assert.equal(c.max_dish_price, 250);
  assert.equal(c.jain_only, true);
});


test("request-only constraints survive relevant clarification and explicit new values replace old ones", () => {
  const pending = {
    type: "cuisine_dish" as const,
    requestConstraints: { max_dish_price: 300, jain_only: true, spice_preference: "spicy" as const }
  };
  assert.deepEqual(requestConstraintsForFollowUp(pending, { max_dish_price: 350 }), {
    max_dish_price: 350, jain_only: true, spice_preference: "spicy"
  });
  assert.deepEqual(requestConstraintsForFollowUp({ type: "other" }, {}), {});
});


test("null optional model constraints are removed before tool schema validation", () => {
  const result = injectServerConstraintsIntoArgs("search_restaurants", {
    max_eta_minutes: null,
    max_dish_price: null,
    constraints: { max_total: null, max_dish_price: null, max_eta_minutes: null, exclude_allergens: [] }
  }, { diet: "veg", exclude_allergens: ["peanut"] }, {});
  assert.deepEqual(result.constraints, { diet: "veg", exclude_allergens: ["peanut"] });
  assert.equal("max_eta_minutes" in result, false);
  assert.equal("max_dish_price" in result, false);
});
