export type ConversationConfirmationState = "AWAITING_CONFIRMATION" | "AWAITING_HIGH_VALUE";

export type ServerGuardrailDetails = {
  dishName?: unknown;
  allergens?: unknown;
  diet?: unknown;
  amount?: unknown;
  budget?: unknown;
  city?: unknown;
  restaurantName?: unknown;
};

const DENIED_TOOL_CODES = new Set([
  "ALLERGEN_CONFLICT",
  "DIET_VIOLATION",
  "BUDGET_EXCEEDED",
  "RESTAURANT_CLOSED",
  "NOT_SERVICEABLE",
  "CART_RESTAURANT_MISMATCH",
  "BUDGET_RECONFIRM_REQUIRED"
]);

function safeLabel(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 80);
  return clean || fallback;
}

function amount(value: unknown): string | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? "₹" + Math.round(value).toLocaleString("en-IN")
    : null;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string")
    .map(item => safeLabel(item, "")).filter(Boolean).slice(0, 8);
}

export function isServerGuardrailError(isError: boolean, code?: string): boolean {
  return isError || Boolean(code && (
    DENIED_TOOL_CODES.has(code) || code.startsWith("CONFIRMATION_")
  ));
}

export function confirmationStateForAcknowledgements(
  acknowledgements: readonly string[]
): ConversationConfirmationState {
  return acknowledgements.some(code => code === "ABOVE_2000" || code === "OVER_DEFAULT_BUDGET")
    ? "AWAITING_HIGH_VALUE"
    : "AWAITING_CONFIRMATION";
}

export function buildAcknowledgementWarning(
  acknowledgements: readonly string[],
  total: unknown
): string {
  const formattedTotal = amount(total);
  const reasons: string[] = [];
  if (acknowledgements.includes("ABOVE_2000")) {
    reasons.push(formattedTotal
      ? `The order total is ${formattedTotal}, above ₹2,000.`
      : "The order total is above ₹2,000.");
  }
  if (acknowledgements.includes("OVER_DEFAULT_BUDGET")) {
    reasons.push("The order is above your saved default budget.");
  }
  return [
    ...reasons,
    "Please review the order details. An additional acknowledgement is required before this order can be placed."
  ].join(" ");
}

export function buildGuardrailErrorMessage(
  code: string | undefined,
  details: ServerGuardrailDetails = {},
  args: Record<string, unknown> = {}
): string {
  const dishName = safeLabel(details.dishName, "that dish");
  const inputConstraints = args.constraints && typeof args.constraints === "object"
    ? args.constraints as Record<string, unknown> : {};
  const detailAllergens = stringList(details.allergens);
  const allergens = detailAllergens.length ? detailAllergens : stringList(inputConstraints.exclude_allergens);
  const diet = safeLabel(details.diet ?? inputConstraints.diet, "saved dietary rules");
  const blocked = allergens.length ? allergens.join(", ") : "a declared allergen";
  const amountText = amount(details.amount);
  const budgetText = amount(details.budget);
  const city = safeLabel(details.city, "");

  switch (code) {
    case "ALLERGEN_CONFLICT":
      return `I can't add ${dishName} because it contains ${blocked}, which conflicts with your saved allergen restrictions. Your basket has not been changed.`;
    case "ALLERGEN_DATA_UNKNOWN":
      return `I can't verify the allergen information for ${dishName}, so I won't add it. Your basket has not been changed.`;
    case "DIET_VIOLATION":
      return `I can't add ${dishName} because it doesn't meet your ${diet} dietary requirement. Your basket has not been changed.`;
    case "BUDGET_EXCEEDED":
      if (amountText && budgetText) {
        const change = dishName === "that dish" ? "The order" : `Adding ${dishName}`;
        return `${change} would bring the basket to ${amountText}, above your stated limit of ${budgetText}. I kept the basket unchanged.`;
      }
      return "That change would exceed the budget you set. I kept the basket unchanged.";
    case "RESTAURANT_CLOSED":
      return "That restaurant is currently closed, so I can't add the item or prepare an order preview.";
    case "NOT_SERVICEABLE":
      return city
        ? `That restaurant is outside your saved service city of ${city}, so I can't add it.`
        : "That restaurant is outside your saved service area, so I can't add it.";
    case "CART_RESTAURANT_MISMATCH":
      return "Your basket already belongs to another restaurant. I haven't replaced it; choose an item from the same restaurant or clear the basket first.";
    case "BUDGET_RECONFIRM_REQUIRED":
      return "This order needs one more explicit acknowledgement. Review the total and confirm once more before it can be placed.";
    default:
      if (code?.startsWith("CONFIRMATION_")) {
        return "That order preview is no longer valid. Please review your basket and create a fresh preview.";
      }
      return "I couldn't complete that ordering step. Please review your basket before continuing.";
  }
}

export function shouldStopAfterServerGuardrail(
  handled: boolean,
  steps: readonly unknown[]
): boolean {
  return handled && steps.length > 0;
}
