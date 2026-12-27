import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSearchMenuPreview,
  isSpicyDish,
  matchesDishQuery,
  normalizeDishSearchQuery
} from "../src/server/domain/search-utils";

const dishes = [
  { id: "D1", name: "Paneer Biryani", price: 592, vegType: "veg", jainFriendly: false, spiceLevel: 3, allergens: ["dairy"], prepMinutes: 25 },
  { id: "D2", name: "Vegetable Pulao", price: 210, vegType: "veg", jainFriendly: true, spiceLevel: 1, allergens: [], prepMinutes: 15 },
  { id: "D3", name: "Paneer Tikka Biryani", price: 640, vegType: "veg", jainFriendly: false, spiceLevel: 4, allergens: ["dairy"], prepMinutes: 30 },
  { id: "D4", name: "Mushroom Biryani", price: 360, vegType: "veg", jainFriendly: true, spiceLevel: 2, allergens: [], prepMinutes: 20 },
  { id: "D5", name: "Egg Biryani", price: 310, vegType: "egg", jainFriendly: false, spiceLevel: 2, allergens: ["egg"], prepMinutes: 18 }
];

test("broad natural-language requests normalize to undefined query", () => {
  for (const phrase of [
    "Something spicy under ₹300",
    "Find something spicy for dinner",
    "Show me Jain-friendly dishes nearby",
    "Find the fastest options under 25 minutes"
  ]) {
    assert.equal(normalizeDishSearchQuery(phrase), undefined, phrase);
  }
});

test("specific dish queries are preserved", () => {
  assert.equal(normalizeDishSearchQuery("paneer biryani"), "paneer biryani");
  assert.equal(normalizeDishSearchQuery("spicy masala dosa"), "masala dosa");
});

test("spicy threshold requires spiceLevel >= 4", () => {
  assert.equal(isSpicyDish(0), false);
  assert.equal(isSpicyDish(1), false);
  assert.equal(isSpicyDish(2), false);
  assert.equal(isSpicyDish(3), false);
  assert.equal(isSpicyDish(4), true);
});

test("dish query matching handles case and token order", () => {
  assert.equal(matchesDishQuery("Paneer Biryani", "paneer biryani"), true);
  assert.equal(matchesDishQuery("Paneer Tikka Biryani", "biryani paneer"), true);
  assert.equal(matchesDishQuery("Mushroom Biryani", "paneer biryani"), false);
});

test("menu preview ranks exact request matches first and stays compact", () => {
  const preview = buildSearchMenuPreview(dishes, "paneer biryani");
  assert.equal(preview.length, 3);
  assert.equal(preview[0]?.id, "D1");
  assert.equal(preview[1]?.id, "D3");
  assert.equal(buildSearchMenuPreview(dishes, "paneer biryani", 20).length, 3);
});

test("menu preview ranks spicy dishes first when requested", () => {
  const preview = buildSearchMenuPreview(dishes, undefined, 4, "spicy");
  assert.equal(preview[0]?.id, "D3");
  assert.equal(preview[1]?.id, "D1");
});
