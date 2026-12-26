import test from "node:test";
import assert from "node:assert/strict";
import { isShortAffirmative, isShortNegative, parseChatConstraints } from "../src/server/chat/constraint-parser";

test("extracts per-dish price ceiling without confusing it with order total", () => {
  const result = parseChatConstraints("Something spicy under ₹300");
  assert.equal(result.max_dish_price, 300);
  assert.equal(result.max_total, undefined);
  assert.equal(result.spice_preference, "spicy");

  const rsResult = parseChatConstraints("A dish below Rs. 350");
  assert.equal(rsResult.max_dish_price, 350);
  assert.equal(rsResult.max_total, undefined);
});

test("time units produce ETA ceilings in minutes and never monetary constraints", () => {
  for (const [msg, eta] of [
    ["Under 30 seconds", 1],
    ["Under 25 minutes", 25],
    ["Within 25 minutes", 25],
    ["Find the fastest options under 25 minutes", 25],
    ["Delivery within 30 mins", 30],
    ["Arrive in 20 minutes", 20],
    ["Delivery within 1 hour", 60],
    ["Arrive in 2 hours", 120]
  ] as const) {
    const result = parseChatConstraints(msg);
    assert.equal(result.max_eta_minutes, eta, msg);
    assert.equal(result.max_total, undefined, msg);
    assert.equal(result.max_dish_price, undefined, msg);
  }
});

test("extracts order-total ceiling when explicitly stated", () => {
  const result = parseChatConstraints("Keep my total order under ₹500");
  assert.equal(result.max_total, 500);
  assert.equal(result.max_dish_price, undefined);
});

test("parses budget refinement only after an explicit budget clarification", () => {
  assert.equal(parseChatConstraints("350 at best").max_total, undefined);
  const refined = parseChatConstraints("350 at best", { afterBudgetClarification: true });
  assert.equal(refined.max_total, 350);
  assert.equal(refined.is_budget_refinement, true);
});

test("recognizes person diet but does not treat dish preferences as user diet", () => {
  assert.equal(parseChatConstraints("I am vegetarian").diet, "veg");
  assert.equal(parseChatConstraints("I am non-veg").diet, "nonveg");
  assert.equal(parseChatConstraints("I want veg biryani").diet, undefined);
  const jainReq = parseChatConstraints("Show me Jain-friendly dishes nearby");
  assert.equal(jainReq.diet, undefined);
  assert.equal(jainReq.jain_only, true);
});

test("normalizes explicit allergen restrictions", () => {
  assert.deepEqual(
    parseChatConstraints("no peanuts and allergic to dairy").exclude_allergens,
    ["dairy", "peanuts"]
  );
});

test("affirmatives must be a whole short message", () => {
  assert.equal(isShortAffirmative("yes place it"), true);
  assert.equal(isShortAffirmative("haan order karo"), true);
  assert.equal(isShortAffirmative("yes, but make it two"), false);
  assert.equal(isShortNegative("no thanks"), true);
});
