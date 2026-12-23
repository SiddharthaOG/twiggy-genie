import assert from "node:assert/strict";
import test from "node:test";
import { buildSearchMenuPreview, matchesDishQuery } from "../src/server/domain/search-utils";

const dishes = [
  { id: "D1", name: "Paneer Biryani", price: 592, vegType: "veg", jainFriendly: false, spiceLevel: 3, allergens: ["dairy"], prepMinutes: 25 },
  { id: "D2", name: "Vegetable Pulao", price: 210, vegType: "veg", jainFriendly: true, spiceLevel: 1, allergens: [], prepMinutes: 15 },
  { id: "D3", name: "Paneer Tikka Biryani", price: 640, vegType: "veg", jainFriendly: false, spiceLevel: 4, allergens: ["dairy"], prepMinutes: 30 },
  { id: "D4", name: "Mushroom Biryani", price: 360, vegType: "veg", jainFriendly: true, spiceLevel: 2, allergens: [], prepMinutes: 20 },
  { id: "D5", name: "Egg Biryani", price: 310, vegType: "egg", jainFriendly: false, spiceLevel: 2, allergens: ["egg"], prepMinutes: 18 }
];

test("dish query matching handles case and token order", () => {
  assert.equal(matchesDishQuery("Paneer Biryani", "paneer biryani"), true);
  assert.equal(matchesDishQuery("Paneer Tikka Biryani", "biryani paneer"), true);
  assert.equal(matchesDishQuery("Mushroom Biryani", "paneer biryani"), false);
});

test("menu preview ranks exact request matches first and stays compact", () => {
  const preview = buildSearchMenuPreview(dishes, "paneer biryani");
  assert.equal(preview.length, 4);
  assert.equal(preview[0]?.id, "D1");
  assert.equal(preview[1]?.id, "D3");
  assert.equal(buildSearchMenuPreview(dishes, "paneer biryani", 20).length, 5);
});

test("menu preview contains only candidates already filtered by policy", () => {
  const safeCandidates = dishes.filter(dish => dish.vegType === "veg" && !dish.allergens.includes("dairy"));
  const preview = buildSearchMenuPreview(safeCandidates, "biryani");
  assert.deepEqual(preview.map(dish => dish.id), ["D4", "D2"]);
  assert.equal(preview.every(dish => dish.vegType === "veg" && !dish.allergens.includes("dairy")), true);
});
