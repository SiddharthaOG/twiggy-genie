import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyClarificationMessage,
  resolvePendingClarification,
  shouldAcceptBudgetRefinement,
  shouldCarryForwardLimit
} from "../src/server/chat/clarification-state";

test("classifies budget and ETA clarifications separately", () => {
  assert.equal(classifyClarificationMessage("What is your budget?")?.type, "budget");
  assert.equal(classifyClarificationMessage("How soon do you need it?")?.type, "eta");
});

test("classifies cuisine and dietary clarifications separately", () => {
  assert.equal(classifyClarificationMessage("Which cuisine would you prefer?")?.type, "cuisine_dish");
  assert.equal(classifyClarificationMessage("Would you prefer spicy or mild?")?.type, "dietary_preference");
});

test("generic closers and order-confirmation questions do not create clarification state", () => {
  assert.equal(classifyClarificationMessage("Anything else?"), null);
  assert.equal(classifyClarificationMessage("Would you like me to place the order?"), null);
  assert.equal(classifyClarificationMessage("Should I place the order now?"), null);
});

test("legacy boolean-only clarification never authorizes a bare budget refinement", () => {
  const legacy = resolvePendingClarification({ askedClarification: true, clarificationType: null, clarificationContext: null });
  assert.equal(legacy, null);
  assert.equal(shouldAcceptBudgetRefinement(legacy), false);
});

test("only typed budget clarification accepts a bare budget refinement", () => {
  assert.equal(shouldAcceptBudgetRefinement({ type: "budget", prompt: "What is your budget?" }), true);
  for (const type of ["eta", "cuisine_dish", "dietary_preference", "other"] as const) {
    assert.equal(shouldAcceptBudgetRefinement({ type, prompt: "Clarification?" }), false, type);
  }
});

test("unrelated clarification does not carry previous limits", () => {
  assert.equal(shouldCarryForwardLimit({ type: "other" }, "max_total"), false);
  assert.equal(shouldCarryForwardLimit({ type: "other" }, "max_eta_minutes"), false);
  assert.equal(shouldCarryForwardLimit(null, "max_total"), false);
});

test("specific pending clarifications preserve relevant conversation limits", () => {
  for (const type of ["budget", "eta", "cuisine_dish", "dietary_preference"] as const) {
    assert.equal(shouldCarryForwardLimit({ type }, "max_total"), true, type);
    assert.equal(shouldCarryForwardLimit({ type }, "max_eta_minutes"), true, type);
  }
});


test("typed clarification round-trips request-scoped filters", () => {
  const created = classifyClarificationMessage("Which cuisine would you prefer?", {
    requestConstraints: { max_dish_price: 300, jain_only: true, spice_preference: "spicy" }
  });
  const restored = resolvePendingClarification({
    askedClarification: true,
    clarificationType: created?.type ?? null,
    clarificationContext: created
  });
  assert.equal(restored?.type, "cuisine_dish");
  assert.deepEqual(restored?.requestConstraints, {
    max_dish_price: 300, jain_only: true, spice_preference: "spicy"
  });
});
