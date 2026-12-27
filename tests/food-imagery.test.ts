import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  CUISINE_IMAGES,
  EDITORIAL_BANNER_IMAGE,
  HERO_PANEER_IMAGE,
  resolveDishImage,
  resolveRestaurantImage
} from "../lib/client/food-imagery";

test("all declared editorial image files exist locally in public/editorial", () => {
  const assets = [
    HERO_PANEER_IMAGE,
    EDITORIAL_BANNER_IMAGE,
    ...Object.values(CUISINE_IMAGES)
  ];
  for (const asset of assets) {
    const filePath = path.join(process.cwd(), "public", asset.src.replace(/^\//, ""));
    assert.ok(fs.existsSync(filePath), `Missing image asset: ${asset.src}`);
    const stat = fs.statSync(filePath);
    assert.ok(stat.size > 10_000, `Image asset appears empty/corrupt: ${asset.src} (${stat.size} bytes)`);
  }
});

test("resolveRestaurantImage matches canonical cuisines and returns null for unknown", () => {
  assert.equal(resolveRestaurantImage(["Biryani"])?.key, "biryani");
  assert.equal(resolveRestaurantImage(["South Indian", "Street Food"])?.key, "south-indian");
  assert.equal(resolveRestaurantImage(["  north indian  "])?.key, "north-indian");
  assert.equal(resolveRestaurantImage(["Unknown Cuisine"]), null);
  assert.equal(resolveRestaurantImage([]), null);
  assert.equal(resolveRestaurantImage(undefined), null);
});

test("resolveDishImage matches dish keywords accurately without cross-category mismatches", () => {
  assert.equal(resolveDishImage("Hyderabadi Chicken Biryani", ["North Indian"])?.key, "biryani");
  assert.equal(resolveDishImage("Mysore Masala Dosa", ["South Indian"])?.key, "south-indian");
  assert.equal(resolveDishImage("Veg Hakka Noodles", ["Chinese"])?.key, "chinese");
  assert.equal(resolveDishImage("Gulab Jamun (2 pcs)", ["Desserts"])?.key, "desserts");
  assert.equal(resolveDishImage("Smoked Paneer Tikka Masala", ["North Indian"])?.key, "hero-paneer");
  assert.equal(resolveDishImage("Malabar Fish Curry", ["Seafood"])?.key, "seafood");
  assert.equal(resolveDishImage("Samosa Chaat", ["Street Food"])?.key, "street-food");
  assert.equal(resolveDishImage("Quinoa Avocado Salad Bowl", ["Healthy"])?.key, "healthy");

  // Unknown dish falls back to declared restaurant cuisine, or null if none match
  assert.equal(resolveDishImage("Chef Special", ["Seafood"])?.key, "seafood");
  assert.equal(resolveDishImage("Mystery Plate", ["Experimental Fusion"]), null);
});
