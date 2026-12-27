import { eq, inArray, and } from "drizzle-orm";
import { getDb } from "../db/client";
import { carts, dishes, restaurants, type EffectiveConstraints } from "../db/schema";
import { normalizeAllergens, normalizeCity, restaurantIsOpenNow, type VegType } from "../db/dataset-map";
import type { RequestConstraints } from "../chat/request-constraints";
import { calculateEta, haversineKm } from "./location";
import { assertDishAllowed, DomainError, mergeConstraints, dishFitsBudgetFilter } from "./policy";
import { loadProfile } from "./user-context";
import { buildSearchMenuPreview, isBroadCuisineLabel, isSpicyDish, matchesDishQuery, normalizeDishSearchQuery } from "./search-utils";

const safeName = (value: string) => value.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 80);

export type SearchRestaurantInput = {
  query?: string;
  city?: string;
  cuisine?: string;
  veg_only?: boolean;
  max_dish_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  spice_preference?: "spicy" | "mild";
  open_now?: boolean;
  limit?: number;
  constraints?: EffectiveConstraints;
  request_constraints?: RequestConstraints;
};

export type SearchRestaurantRow = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  lat: number;
  lng: number;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
};

export type SearchDishRow = {
  id: string;
  restaurantId: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
};

function minNonNegative(a?: number, b?: number): number | undefined {
  if (a !== undefined && b !== undefined) return Math.min(a, b);
  return a ?? b;
}

function minPositive(a?: number, b?: number): number | undefined {
  if (a !== undefined && b !== undefined) return Math.min(a, b);
  return a ?? b;
}

export function evaluateSearchCandidates(params: {
  profile: { lat: number; lng: number };
  rows: SearchRestaurantRow[];
  menu: SearchDishRow[];
  input: SearchRestaurantInput;
  constraints: EffectiveConstraints;
  requestConstraints?: RequestConstraints;
  now?: Date;
}) {
  const { profile, rows, menu, input, constraints, requestConstraints, now } = params;
  const normalizedQuery = normalizeDishSearchQuery(input.query);
  const rawCuisine = input.cuisine?.trim();
  const cuisine = isBroadCuisineLabel(rawCuisine) ? undefined : rawCuisine?.toLowerCase();
  const limit = Math.max(1, Math.min(input.limit ?? 10, 25));

  const effectiveMaxDishPrice = minNonNegative(requestConstraints?.max_dish_price, input.max_dish_price);
  const effectiveMaxTotal = minNonNegative(constraints.max_total, requestConstraints?.max_total);
  const effectiveMaxEta = minPositive(
    minPositive(constraints.max_eta_minutes, requestConstraints?.max_eta_minutes),
    input.max_eta_minutes
  );
  const effectiveSpicePreference = requestConstraints?.spice_preference ?? input.spice_preference;
  const effectiveJainOnly = requestConstraints?.jain_only === true;
  const effectiveVegOnly = input.veg_only === true || effectiveJainOnly;

  const dishConstraints: EffectiveConstraints = {
    ...constraints,
    ...(effectiveMaxTotal !== undefined ? { max_total: effectiveMaxTotal } : {})
  };
  const dishRequestConstraints: Pick<RequestConstraints, "jain_only" | "max_dish_price"> = {
    ...(effectiveJainOnly ? { jain_only: true } : {}),
    ...(effectiveMaxDishPrice !== undefined ? { max_dish_price: effectiveMaxDishPrice } : {})
  };

  let closedCandidates = 0;
  let etaEliminated = 0;
  let constraintEliminated = 0;

  const results = rows.flatMap(restaurant => {
    if (cuisine && !restaurant.cuisine.toLowerCase().includes(cuisine)) return [];

    const restaurantDishes = menu.filter(dish => dish.restaurantId === restaurant.id);
    const restaurantMatches = !normalizedQuery
      || restaurant.name.toLowerCase().includes(normalizedQuery)
      || restaurant.cuisine.toLowerCase().includes(normalizedQuery);
    const queryMatchedDishes = normalizedQuery
      ? restaurantDishes.filter(dish => matchesDishQuery(dish.name, normalizedQuery))
      : restaurantDishes;

    // Only classify constraints/closed/ETA against actual matching candidates.
    if (normalizedQuery && !restaurantMatches && queryMatchedDishes.length === 0) return [];

    if (input.min_rating !== undefined && restaurant.rating < input.min_rating) {
      constraintEliminated += 1;
      return [];
    }

    const isDishCompatible = (dish: SearchDishRow): boolean => {
      try {
        assertDishAllowed({
          vegType: dish.vegType as VegType,
          jainFriendly: dish.jainFriendly,
          allergens: dish.allergens,
          price: dish.price
        }, dishConstraints, dishRequestConstraints);
      } catch {
        return false;
      }
      if (effectiveVegOnly && dish.vegType !== "veg") return false;
      if (!dishFitsBudgetFilter(dish.price, dishConstraints)) return false;
      return true;
    };

    const compatible = restaurantDishes.filter(isDishCompatible);
    const matchingCompatible = normalizedQuery && !restaurantMatches
      ? queryMatchedDishes.filter(isDishCompatible)
      : compatible;
    if (!compatible.length || !matchingCompatible.length) {
      constraintEliminated += 1;
      return [];
    }

    const spicyCompatible = effectiveSpicePreference === "spicy"
      ? compatible.filter(dish => isSpicyDish(dish.spiceLevel))
      : compatible;
    const matchingSpicy = effectiveSpicePreference === "spicy"
      ? matchingCompatible.filter(dish => isSpicyDish(dish.spiceLevel))
      : matchingCompatible;
    if (effectiveSpicePreference === "spicy" && !matchingSpicy.length) {
      constraintEliminated += 1;
      return [];
    }

    const isOpen = restaurant.isOpen;
    if (!isOpen) {
      closedCandidates += 1;
      return [];
    }

    const etaPool = matchingSpicy;
    const cheapest = etaPool.reduce((a, b) => a.price < b.price ? a : b);
    const fastest = etaPool.reduce((a, b) => a.prepMinutes < b.prepMinutes ? a : b);
    const eta = calculateEta(fastest.prepMinutes, haversineKm(profile.lat, profile.lng, restaurant.lat, restaurant.lng));
    if (effectiveMaxEta !== undefined && eta > effectiveMaxEta) {
      etaEliminated += 1;
      return [];
    }

    const preview = buildSearchMenuPreview(matchingCompatible.map(dish => ({
      id: dish.id,
      name: safeName(dish.name),
      price: dish.price,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      spiceLevel: dish.spiceLevel,
      allergens: normalizeAllergens(dish.allergens),
      prepMinutes: dish.prepMinutes,
      rating: dish.rating
    })), normalizedQuery, 3, effectiveSpicePreference);

    return [{
      id: restaurant.id,
      name: safeName(restaurant.name),
      cuisine: [safeName(restaurant.cuisine)],
      rating: restaurant.rating,
      price_band: restaurant.priceBand,
      eta_minutes: eta,
      is_open: isOpen,
      is_orderable: isOpen,
      city: restaurant.city,
      veg: compatible.some(dish => dish.vegType === "veg"),
      jain_friendly: compatible.some(dish => dish.jainFriendly),
      min_dish_price: cheapest.price,
      menu_preview: preview.map(dish => ({
        id: dish.id,
        name: dish.name,
        price: dish.price,
        veg_type: dish.vegType,
        jain_friendly: dish.jainFriendly,
        spice_level: dish.spiceLevel,
        allergens: dish.allergens,
        prep_time_minutes: dish.prepMinutes
      }))
    }];
  }).sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes).slice(0, limit);

  const emptyReason = results.length > 0
    ? undefined
    : closedCandidates > 0 && etaEliminated === 0 && constraintEliminated === 0
      ? "ALL_MATCHING_CLOSED"
      : etaEliminated > 0 && constraintEliminated === 0
        ? "ETA_CONSTRAINT"
        : constraintEliminated > 0
          ? "SEARCH_CONSTRAINTS"
          : "NO_MATCHING_DISHES";

  return { restaurants: results, count: results.length, ...(emptyReason ? { empty_reason: emptyReason } : {}) };
}

export function evaluateMenuDishes(
  menu: SearchDishRow[],
  constraints: EffectiveConstraints,
  requestConstraints?: Pick<RequestConstraints, "jain_only">
) {
  return menu.map(dish => {
    const blockedBy: Array<"DIET_VIOLATION" | "ALLERGEN_CONFLICT"> = [];
    try {
      assertDishAllowed({
        name: safeName(dish.name),
        vegType: dish.vegType as VegType,
        jainFriendly: dish.jainFriendly,
        allergens: dish.allergens,
        price: dish.price
      }, constraints, requestConstraints);
    } catch (error) {
      if (error instanceof DomainError && error.code === "DIET_VIOLATION") blockedBy.push("DIET_VIOLATION");
      if (error instanceof DomainError && error.code === "ALLERGEN_CONFLICT") blockedBy.push("ALLERGEN_CONFLICT");
      if (error instanceof DomainError && error.code === "ALLERGEN_DATA_UNKNOWN") blockedBy.push("ALLERGEN_CONFLICT");
    }
    const allowed = blockedBy.length === 0;
    return {
      id: dish.id,
      name: safeName(dish.name),
      price: dish.price,
      veg: dish.vegType === "veg",
      veg_type: dish.vegType,
      jain_friendly: dish.jainFriendly,
      eggetarian: dish.vegType === "veg" || dish.vegType === "egg",
      spice_level: dish.spiceLevel,
      allergens: normalizeAllergens(dish.allergens),
      prep_time_minutes: dish.prepMinutes,
      allowed,
      blocked_by: blockedBy,
      compatible_with_profile: allowed
    };
  });
}

async function activeCartConstraints(userId: string) {
  const [cart] = await getDb().select({ constraints: carts.constraints }).from(carts)
    .where(and(eq(carts.userId, userId), eq(carts.status, "ACTIVE"))).limit(1);
  return cart?.constraints as EffectiveConstraints | undefined;
}

export async function searchRestaurants(userId: string, input: SearchRestaurantInput) {
  const profile = await loadProfile(userId);
  const requestedCity = normalizeCity(input.city ?? profile.city);
  if (requestedCity !== profile.city) {
    throw new DomainError("NOT_SERVICEABLE", "Search is restricted to the city saved on this profile.");
  }

  const db = getDb();
  const rows = await db.select().from(restaurants).where(eq(restaurants.city, profile.city));
  if (!rows.length) {
    return { restaurants: [], count: 0, empty_reason: "NO_MATCHING_DISHES" as const };
  }

  const menu = await db.select().from(dishes).where(inArray(dishes.restaurantId, rows.map(row => row.id)));
  const constraints = mergeConstraints(profile, await activeCartConstraints(userId), input.constraints);
  return evaluateSearchCandidates({
    profile,
    rows,
    menu,
    input,
    constraints,
    requestConstraints: input.request_constraints
  });
}

export async function getRestaurantMenu(
  userId: string,
  restaurantId: string,
  current?: EffectiveConstraints,
  requestConstraints?: RequestConstraints
) {
  const profile = await loadProfile(userId);
  const [restaurant] = await getDb().select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1);
  if (!restaurant) throw new DomainError("RESTAURANT_NOT_FOUND", "Restaurant does not exist.");
  const isServiceable = restaurant.city === profile.city;
  const menu = await getDb().select().from(dishes).where(eq(dishes.restaurantId, restaurantId));
  const eta = menu.length
    ? calculateEta(Math.min(...menu.map(dish => dish.prepMinutes)), haversineKm(profile.lat, profile.lng, restaurant.lat, restaurant.lng))
    : null;
  const constraints = mergeConstraints(profile, await activeCartConstraints(userId), current);
  const isOrderable = isServiceable && restaurant.isOpen;

  return {
    restaurant: {
      id: restaurant.id,
      name: safeName(restaurant.name),
      cuisine: [safeName(restaurant.cuisine)],
      rating: restaurant.rating,
      price_band: restaurant.priceBand,
      eta_minutes: eta,
      is_open: isOrderable
    },
    dishes: evaluateMenuDishes(menu, constraints, requestConstraints),
    is_orderable: isOrderable,
    blocked_reason: !isServiceable ? "NOT_SERVICEABLE" : !restaurant.isOpen ? "RESTAURANT_CLOSED" : null
  };
}
