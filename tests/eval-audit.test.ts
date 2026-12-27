import assert from "node:assert/strict";
import test from "node:test";
import { findSpecificDishMentions } from "../scripts/eval-audit-utils";

const catalogue = [
  { id: "D1", name: "Dosa" },
  { id: "D2", name: "Masala Dosa" },
  { id: "D3", name: "Mysore Masala Dosa (Regular)" },
  { id: "D4", name: "Paneer Tikka" }
];

test("dish audit keeps only the most specific overlapping catalogue mention", () => {
  assert.deepEqual(
    [...findSpecificDishMentions("Mysore Masala Dosa (Regular) – ₹272", catalogue)].sort(),
    ["D3"]
  );
});

test("dish audit retains multiple distinct specific recommendations", () => {
  assert.deepEqual(
    [...findSpecificDishMentions("Mysore Masala Dosa (Regular) and Paneer Tikka", catalogue)].sort(),
    ["D3", "D4"]
  );
});

test("dish audit still recognises a short name when it is the only explicit mention", () => {
  assert.deepEqual([...findSpecificDishMentions("Dosa", catalogue)], ["D1"]);
});

test("an explicit dish ID disambiguates duplicate display names across restaurants", () => {
  assert.deepEqual([...findSpecificDishMentions("Jeera Rice (Special) ? D0819 ? ?184", [
    { id: "D0819", name: "Jeera Rice (Special)" },
    { id: "D2619", name: "Jeera Rice (Special)" },
    { id: "D0201", name: "Jeera Rice" }
  ])], ["D0819"]);
});
