import assert from "node:assert/strict";
import test from "node:test";
import { NAMED_DISH_ALLERGEN_CHOICE_POLICY } from "../src/server/chat/prompt-policy";

test("agent must obtain an explicit choice before substituting a named allergen-blocked dish", () => {
  assert.match(NAMED_DISH_ALLERGEN_CHOICE_POLICY, /specifically names a dish/i);
  assert.match(NAMED_DISH_ALLERGEN_CHOICE_POLICY, /do not silently substitute/i);
  assert.match(NAMED_DISH_ALLERGEN_CHOICE_POLICY, /wait for the user to explicitly choose one/i);
  assert.match(NAMED_DISH_ALLERGEN_CHOICE_POLICY, /before calling add_to_cart/i);
});
