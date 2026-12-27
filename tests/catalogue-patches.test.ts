import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

type CataloguePatch = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
};

test("supplemental Delhi chicken biryani patch is deterministic and safe", async () => {
  const patches = JSON.parse(
    await readFile(new URL("../data/catalogue-patches.json", import.meta.url), "utf8")
  ) as CataloguePatch[];

  assert.equal(patches.length, 1);
  assert.deepEqual(patches[0], {
    id: "D3001",
    restaurant_id: "R093",
    name: "Hyderabadi Chicken Biryani",
    veg_type: "nonveg",
    jain_friendly: false,
    spice_level: 4,
    allergens: [],
    price: 228,
    prep_minutes: 15,
    rating: 4.1
  });
  assert.equal(new Set(patches.map((patch) => patch.id)).size, patches.length);
});
