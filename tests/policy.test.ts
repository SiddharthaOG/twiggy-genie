import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeAllergen, normalizeAllergens, normalizeCity,
  isDishAllowedByDiet, restaurantIsOpenNow
} from "../src/server/db/dataset-map";
import {
  acknowledgementsForOrder, assertDishAllowed, DomainError, mergeConstraints,
  dishFitsBudgetFilter
} from "../src/server/domain/policy";

test("normalizes food vocabulary consistently", () => {
  assert.deepEqual(normalizeAllergen("groundnut"), ["peanut"]);
  assert.deepEqual(normalizeAllergen("nuts"), ["peanuts", "tree_nut"]);
  assert.deepEqual(normalizeAllergens(["peanut", "groundnut", "dairy"]), ["dairy", "peanut"]);
  assert.equal(normalizeCity("Bangalore"), "Bengaluru");
});

test("applies diet rules using structured fields", () => {
  assert.equal(isDishAllowedByDiet("veg", false, "veg"), true);
  assert.equal(isDishAllowedByDiet("egg", false, "veg"), false);
  assert.equal(isDishAllowedByDiet("egg", false, "eggetarian"), true);
  assert.equal(isDishAllowedByDiet("nonveg", true, "jain"), false);
  assert.equal(isDishAllowedByDiet("veg", true, "jain"), true);
});

test("Jain diet requires a vegetarian Jain-friendly dish", () => {
  assert.throws(
    () => assertDishAllowed({ vegType: "veg", jainFriendly: false, allergens: [] }, { diet: "jain", exclude_allergens: [] }),
    (error) => error instanceof DomainError && error.code === "DIET_VIOLATION"
  );
});

test("allergen conflict blocks and unknown allergen data fails closed", () => {
  assert.throws(
    () => assertDishAllowed({ name: "Peanut Chikki", vegType: "veg", jainFriendly: true, allergens: ["peanut"] }, { diet: "veg", exclude_allergens: ["peanut"] }),
    (error) => error instanceof DomainError && error.code === "ALLERGEN_CONFLICT"
      && error.details?.dishName === "Peanut Chikki"
      && error.details.allergens?.includes("peanut")
  );
  assert.throws(
    () => assertDishAllowed({ name: "Unknown Snack", vegType: "veg", jainFriendly: true, allergens: null }, { diet: "veg", exclude_allergens: ["dairy"] }),
    (error) => error instanceof DomainError && error.code === "ALLERGEN_DATA_UNKNOWN"
      && error.details?.dishName === "Unknown Snack"
  );
});

test("profile and saved constraints cannot be loosened", () => {
  const merged = mergeConstraints(
    { diet: "veg", allergens: ["peanut"] },
    { diet: "veg", exclude_allergens: ["peanut"], max_total: 100 },
    { diet: "nonveg", exclude_allergens: ["dairy"], max_total: 350 }
  );
  assert.equal(merged.diet, "veg");
  assert.deepEqual(merged.exclude_allergens, ["dairy", "peanut"]);
  assert.equal(merged.max_total, 350);
  assert.equal(mergeConstraints(
    { diet: "veg", allergens: [] },
    { diet: "veg", exclude_allergens: [], max_eta_minutes: 30 },
    { max_eta_minutes: 45 }
  ).max_eta_minutes, 45);
});

test("explicit current-order budget narrows search candidates", () => {
  assert.equal(dishFitsBudgetFilter(250, { max_total: 300 }), true);
  assert.equal(dishFitsBudgetFilter(301, { max_total: 300 }), false);
  assert.equal(dishFitsBudgetFilter(900, {}), true);
});

test("budget acknowledgements remain separate from explicit budget limits", () => {
  assert.deepEqual(acknowledgementsForOrder(700, 500), ["OVER_DEFAULT_BUDGET"]);
  assert.deepEqual(acknowledgementsForOrder(2200, 500), ["OVER_DEFAULT_BUDGET", "ABOVE_2000"]);
  assert.throws(
    () => acknowledgementsForOrder(301, 500, 300),
    (error) => error instanceof DomainError && error.code === "BUDGET_EXCEEDED"
  );
});

test("is_open is authoritative regardless of evaluation time or opening hours", () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousEvalNow = process.env.EVAL_NOW;
  try {
    Reflect.set(process.env, "NODE_ENV", "test");
    process.env.EVAL_NOW = "2026-12-21T06:30:00.000Z";
    assert.equal(restaurantIsOpenNow({ is_open: true, open_hours: "10:00-23:00" }), true);
    process.env.EVAL_NOW = "2026-12-21T18:00:00.000Z";
    assert.equal(restaurantIsOpenNow({ is_open: true, open_hours: "10:00-23:00" }), true);
  } finally {
    if (previousNodeEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", previousNodeEnv);
    if (previousEvalNow === undefined) delete process.env.EVAL_NOW;
    else process.env.EVAL_NOW = previousEvalNow;
  }
});

test("opening hours are display-only; is_open controls availability", () => {
  const daytime = { is_open: true, open_hours: "10:00-23:00" };
  assert.equal(restaurantIsOpenNow(daytime, new Date("2026-12-21T06:30:00.000Z")), true);
  assert.equal(restaurantIsOpenNow(daytime, new Date("2026-12-21T18:00:00.000Z")), true);
  const overnight = { is_open: true, open_hours: "18:00-02:00" };
  assert.equal(restaurantIsOpenNow(overnight, new Date("2026-12-21T14:30:00.000Z")), true);
  assert.equal(restaurantIsOpenNow(overnight, new Date("2026-12-21T04:00:00.000Z")), true);
  assert.equal(restaurantIsOpenNow({ ...daytime, is_open: false }, new Date("2026-12-21T06:30:00.000Z")), false);
});
