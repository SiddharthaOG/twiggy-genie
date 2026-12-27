import assert from "node:assert/strict";
import test from "node:test";
import { calculateEta, getCityCenter, haversineKm } from "../src/server/domain/location";
import { normalizeAllergens, normalizeCity, restaurantIsOpenNow, isDishAllowedByDiet } from "../src/server/db/dataset-map";
import { isSpicyDish, buildSearchMenuPreview } from "../src/server/domain/search-utils";
import { evaluateSearchCandidates } from "../src/server/domain/search";
import type { EffectiveConstraints } from "../src/server/db/schema";

const centres = {
  Bengaluru: { lat: 12.9680, lng: 77.5871 }, Mumbai: { lat: 19.0590, lng: 72.8782 },
  Delhi: { lat: 28.6225, lng: 77.2146 }, Hyderabad: { lat: 17.3892, lng: 78.4804 },
  Pune: { lat: 18.5116, lng: 73.8745 }, Chennai: { lat: 13.0689, lng: 80.2747 }
} as const;

test("all six frozen city-centre coordinates are exact and independent of database rows", () => {
  for (const [city, expected] of Object.entries(centres)) assert.deepEqual(getCityCenter(city), expected);
  assert.equal(getCityCenter("Unknown City"), null);
});

test("city aliases normalise to the frozen canonical city names", () => {
  assert.equal(normalizeCity("Bangalore"), "Bengaluru");
  assert.equal(normalizeCity("Bombay"), "Mumbai");
  assert.equal(normalizeCity("New Delhi"), "Delhi");
  assert.equal(normalizeCity("Poona"), "Pune");
  assert.equal(normalizeCity("Madras"), "Chennai");
});

test("peanut, peanuts and groundnut all map to the canonical peanut tag", () => {
  assert.deepEqual(normalizeAllergens(["peanut", "peanuts", "groundnut"]), ["peanut"]);
});

test("eggetarian includes egg dishes but excludes non-vegetarian dishes", () => {
  assert.equal(isDishAllowedByDiet("egg", false, "eggetarian"), true);
  assert.equal(isDishAllowedByDiet("veg", true, "eggetarian"), true);
  assert.equal(isDishAllowedByDiet("nonveg", false, "eggetarian"), false);
});

test("is_open is authoritative and open_hours are not enforced", () => {
  assert.equal(restaurantIsOpenNow({ is_open: true, open_hours: "10:00-10:01" }, new Date("2026-12-26T00:00:00Z")), true);
  assert.equal(restaurantIsOpenNow({ is_open: false, open_hours: "00:00-23:59" }), false);
});

test("ETA uses haversine distance, 20 km/h and ceiling rounding", () => {
  assert.equal(haversineKm(0, 0, 0, 0), 0);
  assert.equal(calculateEta(12, 0), 12);
  assert.equal(calculateEta(12, 1), 15);
  assert.equal(calculateEta(12, 1.01), 16);
});

test("spicy means spice level four or higher and menu preview is capped at three", () => {
  assert.equal(isSpicyDish(3), false);
  assert.equal(isSpicyDish(4), true);
  const items = [1, 2, 3, 4, 5].map(n => ({ id: String(n), name: `Dish ${n}`, price: n, vegType: "veg", jainFriendly: true, spiceLevel: n, allergens: [], prepMinutes: n }));
  assert.equal(buildSearchMenuPreview(items, undefined).length, 3);
});

test("restaurant search excludes closed restaurants even without open_now=true", () => {
  const result = evaluateSearchCandidates({
    profile: { lat: 17.3892, lng: 78.4804 },
    rows: [{ id: "R1", name: "Open Hours Irrelevant", city: "Hyderabad", cuisine: "South Indian", lat: 17.3892, lng: 78.4804, rating: 4.5, openHours: "00:00-00:01", isOpen: true, priceBand: 2 },
      { id: "R2", name: "Closed", city: "Hyderabad", cuisine: "South Indian", lat: 17.3892, lng: 78.4804, rating: 4.9, openHours: "00:00-23:59", isOpen: false, priceBand: 2 }],
    menu: [{ id: "D1", restaurantId: "R1", name: "Paneer Dosa", vegType: "veg", jainFriendly: true, spiceLevel: 4, allergens: [], price: 200, prepMinutes: 10, rating: 4.5 },
      { id: "D2", restaurantId: "R2", name: "Paneer Dosa", vegType: "veg", jainFriendly: true, spiceLevel: 4, allergens: [], price: 200, prepMinutes: 10, rating: 4.5 }],
    input: {}, constraints: { diet: "veg", exclude_allergens: [] } as EffectiveConstraints,
    now: new Date("2026-12-26T04:00:00Z")
  });
  assert.deepEqual(result.restaurants.map(r => r.id), ["R1"]);
});

test("search ETA is based on the fastest matched dish, not an unrelated faster dish", () => {
  const result = evaluateSearchCandidates({
    profile: { lat: 17.3892, lng: 78.4804 },
    rows: [{ id: "R1", name: "Dosa House", city: "Hyderabad", cuisine: "South Indian", lat: 17.3892, lng: 78.4804, rating: 4.5, openHours: "00:00-23:59", isOpen: true, priceBand: 2 }],
    menu: [{ id: "D1", restaurantId: "R1", name: "Paneer Dosa", vegType: "veg", jainFriendly: true, spiceLevel: 4, allergens: [], price: 200, prepMinutes: 20, rating: 4.5 },
      { id: "D2", restaurantId: "R1", name: "Idli", vegType: "veg", jainFriendly: true, spiceLevel: 4, allergens: [], price: 100, prepMinutes: 2, rating: 4.5 }],
    input: { query: "Paneer Dosa" }, constraints: { diet: "veg", exclude_allergens: [] } as EffectiveConstraints
  });
  assert.equal(result.restaurants[0]?.eta_minutes, 20);
});
