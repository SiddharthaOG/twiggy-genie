import assert from "node:assert/strict";
import test from "node:test";
import { evaluateSearchCandidates } from "../src/server/domain/search";
import { assertDishAllowed, DomainError } from "../src/server/domain/policy";
import type { EffectiveConstraints } from "../src/server/db/schema";

const profile = { lat: 17.385, lng: 78.4867 };
const openRestaurant = {
  id: "restaurant-1", name: "South Indian Kitchen", city: "Hyderabad",
  cuisine: "South Indian", lat: profile.lat, lng: profile.lng, rating: 4.5,
  openHours: "00:00-23:59", isOpen: true, priceBand: 2
};
const baseConstraints: EffectiveConstraints = { diet: "veg", exclude_allergens: ["peanuts"] };
const now = new Date("2026-12-26T04:00:00.000Z");

function dish(overrides: Partial<{
  id: string; restaurantId: string; name: string; vegType: string; jainFriendly: boolean;
  spiceLevel: number; allergens: string[]; price: number; prepMinutes: number; rating: number;
}> = {}) {
  return {
    id: "dish-1", restaurantId: "restaurant-1", name: "Paneer Biryani", vegType: "veg",
    jainFriendly: true, spiceLevel: 2, allergens: [], price: 250, prepMinutes: 10,
    rating: 4.5, ...overrides
  };
}

test("request-scoped Jain-only and per-dish price restrictions are enforced by policy", () => {
  assert.throws(
    () => assertDishAllowed({ name: "Paneer Snack", vegType: "veg", jainFriendly: false, allergens: [], price: 200 },
      { diet: "veg", exclude_allergens: [] }, { jain_only: true }),
    (error: unknown) => error instanceof DomainError && error.code === "DIET_VIOLATION"
  );
  assert.throws(
    () => assertDishAllowed({ name: "Paneer Snack", vegType: "veg", jainFriendly: true, allergens: [], price: 350 },
      { diet: "veg", exclude_allergens: [] }, { max_dish_price: 300 }),
    (error: unknown) => error instanceof DomainError && error.code === "BUDGET_EXCEEDED"
  );
  assert.doesNotThrow(() => assertDishAllowed(
    { name: "Jain Snack", vegType: "veg", jainFriendly: true, allergens: [], price: 250 },
    { diet: "veg", exclude_allergens: [] }, { jain_only: true, max_dish_price: 300 }
  ));
});

test("non-matching low-rated restaurants do not corrupt ALL_MATCHING_CLOSED", () => {
  const result = evaluateSearchCandidates({
    profile,
    rows: [
      { ...openRestaurant, id: "closed-match", isOpen: false, openHours: "11:00-23:00", rating: 4.5 },
      { ...openRestaurant, id: "unrelated-low-rating", name: "Cafe", cuisine: "Cafe", rating: 1 }
    ],
    menu: [dish({ restaurantId: "closed-match", name: "Paneer Biryani" })],
    input: { query: "Paneer Biryani", open_now: true, min_rating: 4 },
    constraints: baseConstraints,
    now
  });
  assert.equal(result.count, 0);
  assert.equal(result.empty_reason, "ALL_MATCHING_CLOSED");
});

test("a matching dish eliminated by Jain-only is reported as SEARCH_CONSTRAINTS", () => {
  const result = evaluateSearchCandidates({
    profile,
    rows: [openRestaurant],
    menu: [dish({ jainFriendly: false })],
    input: { query: "Paneer Biryani" },
    constraints: baseConstraints,
    requestConstraints: { jain_only: true },
    now
  });
  assert.equal(result.count, 0);
  assert.equal(result.empty_reason, "SEARCH_CONSTRAINTS");
});

test("spicy ETA is calculated from a matching spicy dish, not a faster mild dish", () => {
  const result = evaluateSearchCandidates({
    profile,
    rows: [openRestaurant],
    menu: [
      dish({ id: "mild-fast", name: "Mild Paneer Biryani", spiceLevel: 0, prepMinutes: 2 }),
      dish({ id: "spicy-slow", name: "Spicy Paneer Biryani", spiceLevel: 4, prepMinutes: 30 })
    ],
    input: { query: "Paneer Biryani", max_eta_minutes: 5, spice_preference: "spicy" },
    constraints: baseConstraints,
    requestConstraints: { spice_preference: "spicy", max_eta_minutes: 5 },
    now
  });
  assert.equal(result.count, 0);
  assert.equal(result.empty_reason, "ETA_CONSTRAINT");
});
