import test from "node:test";
import assert from "node:assert/strict";
import { isShortAffirmative, isShortNegative, parseChatConstraints } from "../src/server/chat/constraint-parser";

test("extracts a current-order budget and ETA from natural language", () => {
  const result = parseChatConstraints("order something spicy under ₹300 that arrives in 30 minutes");
  assert.equal(result.max_total, 300);
  assert.equal(result.max_eta_minutes, 30);
});

test("recognizes person diet but does not treat a veg dish as user diet", () => {
  assert.equal(parseChatConstraints("I am vegetarian").diet, "veg");
  assert.equal(parseChatConstraints("I am non-veg").diet, "nonveg");
  assert.equal(parseChatConstraints("I want veg biryani").diet, undefined);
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
