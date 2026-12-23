import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAcknowledgementWarning,
  buildGuardrailErrorMessage,
  confirmationStateForAcknowledgements,
  isServerGuardrailError,
  shouldStopAfterServerGuardrail
} from "../src/server/chat/server-guardrails";

test("high-value acknowledgement codes put the conversation in the server-owned high-value state", () => {
  assert.equal(confirmationStateForAcknowledgements(["ABOVE_2000"]), "AWAITING_HIGH_VALUE");
  assert.equal(confirmationStateForAcknowledgements(["OVER_DEFAULT_BUDGET"]), "AWAITING_HIGH_VALUE");
  assert.equal(confirmationStateForAcknowledgements(["OVER_DEFAULT_BUDGET", "ABOVE_2000"]), "AWAITING_HIGH_VALUE");
  assert.equal(confirmationStateForAcknowledgements([]), "AWAITING_CONFIRMATION");
});

test("acknowledgement warning is deterministic and includes the total and reasons", () => {
  assert.equal(
    buildAcknowledgementWarning(["ABOVE_2000", "OVER_DEFAULT_BUDGET"], 2368),
    "The order total is ₹2,368, above ₹2,000. The order is above your saved default budget. Please review the order details. An additional acknowledgement is required before this order can be placed."
  );
});

test("all tool errors and explicit deny-list codes are intercepted by the server", () => {
  assert.equal(isServerGuardrailError(true), true);
  assert.equal(isServerGuardrailError(false, "ALLERGEN_CONFLICT"), true);
  assert.equal(isServerGuardrailError(false, "DIET_VIOLATION"), true);
  assert.equal(isServerGuardrailError(false, "BUDGET_EXCEEDED"), true);
  assert.equal(isServerGuardrailError(false, "RESTAURANT_CLOSED"), true);
  assert.equal(isServerGuardrailError(false, "NOT_SERVICEABLE"), true);
  assert.equal(isServerGuardrailError(false, "CART_RESTAURANT_MISMATCH"), true);
  assert.equal(isServerGuardrailError(false, "CONFIRMATION_USED"), true);
  assert.equal(isServerGuardrailError(false, "BUDGET_RECONFIRM_REQUIRED"), true);
  assert.equal(isServerGuardrailError(false, "INTERNAL_ERROR"), false);
});

test("allergen refusal names the offending dish and allergen without paraphrasing model text", () => {
  assert.equal(
    buildGuardrailErrorMessage("ALLERGEN_CONFLICT", {
      dishName: "Peanut Chikki",
      allergens: ["peanuts"]
    }),
    "I can't add Peanut Chikki because it contains peanuts, which conflicts with your saved allergen restrictions. Your basket has not been changed."
  );
});

test("diet and budget refusals include the exact server-verified constraint", () => {
  assert.match(
    buildGuardrailErrorMessage("DIET_VIOLATION", { dishName: "Egg Fried Rice", diet: "jain" }),
    /Egg Fried Rice.*jain/
  );
  assert.match(
    buildGuardrailErrorMessage("BUDGET_EXCEEDED", { amount: 425, budget: 300 }),
    /₹425.*₹300/
  );
});

test("confirmation and serviceability errors have fixed server-authored templates", () => {
  assert.match(buildGuardrailErrorMessage("CONFIRMATION_EXPIRED"), /fresh preview/);
  assert.match(buildGuardrailErrorMessage("RESTAURANT_CLOSED"), /currently closed/);
  assert.match(buildGuardrailErrorMessage("NOT_SERVICEABLE", { city: "Hyderabad" }), /Hyderabad/);
  assert.match(buildGuardrailErrorMessage("CART_RESTAURANT_MISMATCH"), /already belongs to another restaurant/);
});

test("a server-handled tool result stops the model loop after the current step", () => {
  assert.equal(shouldStopAfterServerGuardrail(false, [{ toolResults: [{}] }]), false);
  assert.equal(shouldStopAfterServerGuardrail(true, []), false);
  assert.equal(shouldStopAfterServerGuardrail(true, [{ toolResults: [{}] }]), true);
  // Once the tool step is complete, the stop condition prevents a second model step.
  const completedSteps = [{ toolResults: [{ toolName: "add_to_cart" }] }];
  assert.equal(shouldStopAfterServerGuardrail(true, completedSteps), true);
});
