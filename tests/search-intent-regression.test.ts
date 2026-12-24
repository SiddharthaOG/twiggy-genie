import assert from "node:assert/strict";
import test from "node:test";
import { buildSearchMenuPreview, isBroadCuisineLabel, normalizeDishSearchQuery } from "../src/server/domain/search-utils";
import { assertDishAllowed, dishFitsBudgetFilter } from "../src/server/domain/policy";

const candidates = [
  { id: "D1731", name: "Sprouts Chaat (Special)", price: 270, vegType: "veg", jainFriendly: true, spiceLevel: 3, allergens: [], prepMinutes: 12 },
  { id: "D1444", name: "Mysore Masala Dosa (Special)", price: 272, vegType: "veg", jainFriendly: true, spiceLevel: 4, allergens: [], prepMinutes: 14 }
];

test("broad spicy vegetarian budget request is not treated as a literal dish-name query", () => {
  assert.equal(normalizeDishSearchQuery("Hyderabad spicy vegetarian under ₹300 no peanuts"), undefined);
  assert.equal(normalizeDishSearchQuery("Hyderabad mein kuch spicy vegetarian chahiye under ₹300, peanuts bilkul nahi"), undefined);
  assert.equal(isBroadCuisineLabel("spicy"), true);
  assert.equal(isBroadCuisineLabel("vegetarian"), true);
});

test("specific named dishes remain searchable after broad intent words are removed", () => {
  assert.equal(normalizeDishSearchQuery("spicy Sprouts Chaat vegetarian no peanuts under 300"), "sprouts chaat");
});

test("spice preference ranks candidates without filtering the eligible menu", () => {
  const result = buildSearchMenuPreview(candidates, undefined, 4, "spicy");
  assert.deepEqual(result.map(item => item.id), ["D1444", "D1731"]);
  assert.equal(result.length, 2);
});

test("the exact Hyderabad vegetarian no-peanuts under-₹300 candidates remain policy-compatible", () => {
  for (const dish of candidates) {
    assert.equal(dishFitsBudgetFilter(dish.price, { diet: "veg", exclude_allergens: ["peanuts"], max_total: 300 }), true);
    assert.doesNotThrow(() => assertDishAllowed({
      name: dish.name,
      vegType: dish.vegType as "veg",
      jainFriendly: dish.jainFriendly,
      allergens: dish.allergens
    }, { diet: "veg", exclude_allergens: ["peanuts"], max_total: 300 }));
  }
});
