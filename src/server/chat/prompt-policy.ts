/**
 * A model instruction that protects user choice when the requested dish is
 * blocked by a saved allergen restriction. Deterministic tool policy remains
 * the final enforcement boundary.
 */
export const NAMED_DISH_ALLERGEN_CHOICE_POLICY =
  "If a user specifically names a dish that conflicts with their saved diet or allergen restrictions, do not silently substitute or add a different dish. Explain why the named dish is blocked, suggest compliant alternatives, and wait for the user to explicitly choose one before calling add_to_cart for any alternative.";
