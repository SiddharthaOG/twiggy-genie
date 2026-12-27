import { normalizeAllergens, normalizeDiet, type Diet } from "../db/dataset-map";
import type { EffectiveConstraints } from "../db/schema";

export type ParsedChatConstraints = EffectiveConstraints & {
  max_dish_price?: number;
  open_now?: boolean;
  spice_preference?: "spicy" | "mild";
  jain_only?: boolean;
  is_budget_refinement?: boolean;
};

const allergenTerms = [
  "peanuts", "peanut", "groundnut", "tree nuts", "tree nut", "tree_nut", "nuts",
  "gluten", "soy", "dairy", "egg", "shellfish", "fish", "sesame"
];

const TIME_UNIT_LOOKAHEAD = String.raw`(?!\s*(?:min|mins|minute|minutes|hr|hrs|hour|hours|sec|secs|second|seconds)\b)`;

export function parseChatConstraints(
  message: string,
  options: { afterBudgetClarification?: boolean } = {}
): ParsedChatConstraints {
  const text = message.toLowerCase();
  const found: string[] = [];

  for (const term of allergenTerms) {
    const phrases = [
      "no " + term,
      "without " + term,
      "free of " + term,
      "free from " + term,
      "allergic to " + term,
      "allergy to " + term,
      term + "-free",
      term + " free"
    ];
    if (phrases.some((phrase) => text.includes(phrase))) found.push(term);
  }

  let diet: Diet | undefined;
  // Person-level statements only. "Veg biryani" or "Jain-friendly dishes" remains a request-local filter.
  if (/\b(i am|i'm|my diet is|i eat)\s+(?:a\s+)?non[- ]?veg(?:etarian)?\b/.test(text)) {
    diet = "nonveg";
  } else if (/\b(i am|i'm|my diet is|i eat)\s+(?:a\s+)?eggetarian\b/.test(text)) {
    diet = "eggetarian";
  } else if (/\b(i am|i'm|my diet is|i eat)\s+(?:a\s+)?jain\b/.test(text)) {
    diet = "jain";
  } else if (/\b(i am|i'm|my diet is|i eat)\s+(?:a\s+)?vegetarian\b|\b(i am|i'm)\s+veg\b/.test(text)) {
    diet = "veg";
  }

  // Unit-aware ETA parsing: supports seconds, minutes, and hours, converting to integer minutes.
  let maxEtaMinutes: number | undefined;
  const hourMatch =
    text.match(/(?:arrive|arrives|arriving|ready)(?:\s+in)?\s+(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours)\b/i) ??
    text.match(/(?:delivery\s+within|delivered\s+within|within|under|below|less\s+than|max(?:imum)?)\s+(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours)\b/i);
  const minuteMatch =
    text.match(/(?:arrive|arrives|arriving|ready)(?:\s+in)?\s+(\d{1,3})\s*(?:min|mins|minute|minutes)\b/i) ??
    text.match(/(?:delivery\s+within|delivered\s+within|within|under|below|less\s+than|max(?:imum)?)\s+(\d{1,3})\s*(?:min|mins|minute|minutes)\b/i);
  const secondMatch =
    text.match(/(?:arrive|arrives|arriving|ready)(?:\s+in)?\s+(\d{1,4})\s*(?:sec|secs|second|seconds)\b/i) ??
    text.match(/(?:delivery\s+within|delivered\s+within|within|under|below|less\s+than|max(?:imum)?)\s+(\d{1,4})\s*(?:sec|secs|second|seconds)\b/i);
  if (hourMatch) {
    maxEtaMinutes = Math.max(1, Math.round(Number(hourMatch[1]) * 60));
  } else if (minuteMatch) {
    maxEtaMinutes = Number(minuteMatch[1]);
  } else if (secondMatch) {
    maxEtaMinutes = Math.max(1, Math.ceil(Number(secondMatch[1]) / 60));
  }

  // Order-total ceiling (explicit total/cart/order budget).
  const orderTotalMatch = text.match(
    new RegExp(
      String.raw`(?:total(?:\s+order)?|order\s+total|full\s+order|cart(?:\s+total)?|basket(?:\s+total)?)\s+(?:under|below|less\s+than|within|at\s+most|max(?:imum)?)\s*(?:₹|rs\.?\s*)?(\d{2,5})${TIME_UNIT_LOOKAHEAD}`,
      "i"
    )
  );

  // Per-dish price ceiling (dish-level language or currency-marked budget without "total/order").
  const dishPriceMatch = !orderTotalMatch
    ? text.match(
        new RegExp(
          String.raw`(?:(?:under|below|less\s+than|within|budget(?: of)?|max(?:imum)?)\s*(?:₹|rs\.?\s*)(\d{2,5})|(?:dish|dishes|item|items|meal|meals)\s+(?:under|below|less\s+than|within|max(?:imum)?)\s*(?:₹|rs\.?\s*)?(\d{2,5})|(?:under|below|less\s+than|within|budget(?: of)?|max(?:imum)?)\s+(\d{2,5})\s*(?:₹|rs\.?|rupee|rupees)\b)${TIME_UNIT_LOOKAHEAD}`,
          "i"
        )
      )
    : null;

  // Clarification-only budget refinement (e.g., "350 at best" after an explicit budget question).
  const refinementMatch =
    !orderTotalMatch && !dishPriceMatch && options.afterBudgetClarification
      ? text.match(new RegExp(String.raw`^(?:₹|rs\.?\s*)?(\d{2,5})(?:\s+(?:at\s+best|max|maximum|only|total))?[.!]*${TIME_UNIT_LOOKAHEAD}$`, "i"))
      : null;

  const result: ParsedChatConstraints = {};
  if (diet) result.diet = normalizeDiet(diet);
  if (found.length) result.exclude_allergens = normalizeAllergens(found);

  if (orderTotalMatch) {
    result.max_total = Number(orderTotalMatch[1]);
  } else if (dishPriceMatch) {
    const raw = dishPriceMatch[1] ?? dishPriceMatch[2] ?? dishPriceMatch[3];
    if (raw) result.max_dish_price = Number(raw);
  } else if (refinementMatch) {
    result.max_total = Number(refinementMatch[1]);
    result.is_budget_refinement = true;
  }

  if (maxEtaMinutes !== undefined) result.max_eta_minutes = maxEtaMinutes;
  if (/\b(?:open\s+now|currently\s+open|open\s+right\s+now)\b/i.test(text)) result.open_now = true;
  if (/\bspicy\b/i.test(text)) result.spice_preference = "spicy";
  else if (/\bmild\b|\bnot\s+spicy\b|\bless\s+spicy\b/i.test(text)) result.spice_preference = "mild";
  if (/\bjain[- ]?(?:friendly|only)\b|\bonly\s+jain\b/i.test(text)) result.jain_only = true;

  return result;
}

export function isShortAffirmative(value: string): boolean {
  return /^(yes|yes place it|confirm|haan|haan order karo|place order)$/i.test(value.trim().replace(/[.!]+$/, ""));
}

export function isShortNegative(value: string): boolean {
  return /^(no|no thanks|cancel|don't place it|do not place it|nahi)$/i.test(value.trim().replace(/[.!]+$/, ""));
}
