import { eq, inArray, and } from "drizzle-orm";
import { getDb } from "../db/client";
import { carts, dishes, restaurants, type EffectiveConstraints } from "../db/schema";
import { normalizeAllergens, normalizeCity, restaurantIsOpenNow, type VegType } from "../db/dataset-map";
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
};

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
  if (!rows.length) return { restaurants: [], count: 0 };

  const menu = await db.select().from(dishes).where(inArray(dishes.restaurantId, rows.map(row => row.id)));
  const constraints = mergeConstraints(profile, await activeCartConstraints(userId), input.constraints);
  const normalizedQuery = normalizeDishSearchQuery(input.query);
  const rawCuisine = input.cuisine?.trim();
  const cuisine = isBroadCuisineLabel(rawCuisine) ? undefined : rawCuisine?.toLowerCase();
  const limit = Math.max(1, Math.min(input.limit ?? 10, 25));

  const results = rows.flatMap(restaurant => {
    if (cuisine && !restaurant.cuisine.toLowerCase().includes(cuisine)) return [];

    const isOpen = restaurantIsOpenNow({ is_open: restaurant.isOpen, open_hours: restaurant.openHours });
    if (input.open_now !== false && !isOpen) return [];
    if (input.min_rating !== undefined && restaurant.rating < input.min_rating) return [];

    const compatible = menu.filter(dish => {
      if (dish.restaurantId !== restaurant.id) return false;
      try {
        assertDishAllowed({
          vegType: dish.vegType as VegType,
          jainFriendly: dish.jainFriendly,
          allergens: dish.allergens
        }, constraints);
      } catch {
        return false;
      }
      if (input.veg_only && dish.vegType !== "veg") return false;
      if (input.max_dish_price !== undefined && dish.price > input.max_dish_price) return false;
      if (!dishFitsBudgetFilter(dish.price, constraints)) return false;
      return true;
    });

    const restaurantMatches = !normalizedQuery
      || restaurant.name.toLowerCase().includes(normalizedQuery)
      || restaurant.cuisine.toLowerCase().includes(normalizedQuery);
    const matchingDishExists = Boolean(normalizedQuery && compatible.some(dish => matchesDishQuery(dish.name, normalizedQuery)));
    if (normalizedQuery && !restaurantMatches && !matchingDishExists) return [];
    if (!compatible.length) return [];
    if (input.spice_preference === "spicy" && !compatible.some(dish => isSpicyDish(dish.spiceLevel))) return [];

    const cheapest = compatible.reduce((a, b) => a.price < b.price ? a : b);
    const fastest = compatible.reduce((a, b) => a.prepMinutes < b.prepMinutes ? a : b);
    const eta = calculateEta(fastest.prepMinutes, haversineKm(profile.lat, profile.lng, restaurant.lat, restaurant.lng));
    const maxEta = input.max_eta_minutes !== undefined && constraints.max_eta_minutes !== undefined
      ? Math.min(input.max_eta_minutes, constraints.max_eta_minutes)
      : input.max_eta_minutes ?? constraints.max_eta_minutes;
    if (maxEta !== undefined && eta > maxEta) return [];

    const preview = buildSearchMenuPreview(compatible.map(dish => ({
      id: dish.id,
      name: safeName(dish.name),
      price: dish.price,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      spiceLevel: dish.spiceLevel,
      allergens: normalizeAllergens(dish.allergens),
      prepMinutes: dish.prepMinutes,
      rating: dish.rating
    })), normalizedQuery, 4, input.spice_preference);

    return [{
      id: restaurant.id,
      name: safeName(restaurant.name),
      cuisine: [safeName(restaurant.cuisine)],
      rating: restaurant.rating,
      price_band: restaurant.priceBand,
      eta_minutes: eta,
      is_open: isOpen,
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

  return { restaurants: results, count: results.length };
}

export async function getRestaurantMenu(userId: string, restaurantId: string, current?: EffectiveConstraints) {
  const profile = await loadProfile(userId);
  const [restaurant] = await getDb().select().from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1);
  if (!restaurant) throw new DomainError("RESTAURANT_NOT_FOUND", "Restaurant does not exist.");
  if (restaurant.city !== profile.city) {
    throw new DomainError("NOT_SERVICEABLE", "Restaurant is outside the profile's service city.");
  }

  const menu = await getDb().select().from(dishes).where(eq(dishes.restaurantId, restaurantId));
  const eta = menu.length
    ? calculateEta(Math.min(...menu.map(dish => dish.prepMinutes)), haversineKm(profile.lat, profile.lng, restaurant.lat, restaurant.lng))
    : null;
  const constraints = mergeConstraints(profile, await activeCartConstraints(userId), current);
  const isOrderable = restaurantIsOpenNow({ is_open: restaurant.isOpen, open_hours: restaurant.openHours });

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
    dishes: menu.map(dish => ({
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
      compatible_with_profile: (() => {
        try {
          assertDishAllowed({
            vegType: dish.vegType as VegType,
            jainFriendly: dish.jainFriendly,
            allergens: dish.allergens
          }, constraints);
          return true;
        } catch {
          return false;
        }
      })()
    })),
    is_orderable: isOrderable,
    closed_reason: isOrderable ? null : restaurant.isOpen ? "OUTSIDE_OPEN_HOURS" : "RESTAURANT_MARKED_CLOSED"
  };
}
