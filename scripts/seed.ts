import { config } from "dotenv";
config({ path: [".env.local", ".env"] });

import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { getDb, getSqlClient } from "../src/server/db/client";
import { dishes, restaurants } from "../src/server/db/schema";
import {
  normalizeAllergens, normalizeCity, parseOpenHours,
  type DatasetDish, type DatasetRestaurant
} from "../src/server/db/dataset-map";

async function main() {
  const archivePath = resolve("data/twiggy_genie_v1.zip");
  const archive = new Uint8Array(await readFile(archivePath));
  const entries = unzipSync(archive);
  const readJson = <T>(suffix: string): T => {
    const key = Object.keys(entries).find((name) => name.endsWith(suffix));
    if (!key) throw new Error(`Dataset archive is missing ${suffix}`);
    return JSON.parse(strFromU8(entries[key])) as T;
  };

  const rawRestaurants = readJson<DatasetRestaurant[]>("restaurants.json");
  const rawDishes = readJson<DatasetDish[]>("dishes.json");
  // Keep challenge source data immutable; deterministic local corrections live
  // in a separate, versioned supplement applied after the official archive.
  const supplementalDishes = JSON.parse(await readFile(resolve("data/catalogue-patches.json"), "utf8")) as DatasetDish[];
  const allDishes = [...rawDishes, ...supplementalDishes];
  const intents = readJson<unknown[]>("intents.json");
  if (rawRestaurants.length !== 120 || rawDishes.length !== 3000 || intents.length !== 40) {
    throw new Error(`Unexpected dataset counts: restaurants=${rawRestaurants.length}, dishes=${rawDishes.length}, intents=${intents.length}`);
  }

  const restaurantRows = rawRestaurants.map((r) => {
    parseOpenHours(r.open_hours);
    if (!Number.isFinite(r.lat) || !Number.isFinite(r.lng)) throw new Error(`Invalid coordinates for ${r.id}`);
    return {
      id: r.id, name: r.name.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 80),
      city: normalizeCity(r.city), cuisine: r.cuisine, description: r.description ?? null,
      lat: r.lat, lng: r.lng, rating: r.rating, openHours: r.open_hours,
      isOpen: Boolean(r.is_open), priceBand: r.price_band
    };
  });

  const validRestaurantIds = new Set(restaurantRows.map((r) => r.id));
  const dishRows = allDishes.map((d) => {
    if (!validRestaurantIds.has(d.restaurant_id)) throw new Error(`Dish ${d.id} references missing restaurant ${d.restaurant_id}`);
    if (!["veg", "egg", "nonveg"].includes(d.veg_type)) throw new Error(`Dish ${d.id} has unknown veg_type`);
    if (!Array.isArray(d.allergens)) throw new Error(`Dish ${d.id} has unknown allergen data; refusing unsafe seed`);
    return {
      id: d.id, restaurantId: d.restaurant_id,
      name: d.name.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 80),
      vegType: d.veg_type, jainFriendly: Boolean(d.jain_friendly),
      spiceLevel: d.spice_level, allergens: normalizeAllergens(d.allergens),
      price: d.price, prepMinutes: d.prep_minutes, rating: d.rating
    };
  });

  const db = getDb();
  await db.transaction(async (tx) => {
    // Dataset IDs are stable. Do not overwrite a whole batch with one row's values.
    // Existing IDs are left intact, making reruns safe and non-destructive.
    for (let i = 0; i < restaurantRows.length; i += 100) {
      await tx.insert(restaurants).values(restaurantRows.slice(i, i + 100)).onConflictDoNothing();
    }
    for (let i = 0; i < dishRows.length; i += 250) {
      await tx.insert(dishes).values(dishRows.slice(i, i + 250)).onConflictDoNothing();
    }
  });

  const report = {
    seededAt: new Date().toISOString(), archiveBytes: archive.byteLength,
    restaurants: restaurantRows.length, dishes: dishRows.length, officialDishes: rawDishes.length,
    supplementalDishes: supplementalDishes.length, intents: intents.length,
    cities: [...new Set(restaurantRows.map((r) => r.city))].sort(),
    closedRestaurants: restaurantRows.filter((r) => !r.isOpen).length,
    explicitEmptyAllergenLists: rawDishes.filter((d) => d.allergens.length === 0).length,
    conflicts: "Existing IDs were preserved (ON CONFLICT DO NOTHING).",
    descriptionsStoredButNeverReturned: true
  };
  await writeFile(resolve("data/seed-report.json"), JSON.stringify(report, null, 2), "utf8");
  console.log(JSON.stringify(report, null, 2));
}

async function run() {
  let sqlClient: ReturnType<typeof getSqlClient> | undefined;
  try {
    sqlClient = getSqlClient();
    await main();
  } catch (error) {
    console.error("Seed failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    if (sqlClient) await sqlClient.end({ timeout: 5 }).catch(() => undefined);
  }
}
void run();
