import { normalizeAllergens, normalizeDiet, type Diet } from "../db/dataset-map";
import type { EffectiveConstraints } from "../db/schema";

const allergenTerms = [
  "peanuts", "peanut", "groundnut", "tree nuts", "tree nut", "tree_nut", "nuts",
  "gluten", "soy", "dairy", "egg", "shellfish", "fish", "sesame"
];

export function parseChatConstraints(message: string): EffectiveConstraints {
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
  // Person-level statements only. "Veg biryani" remains a food/dish filter.
  if (/\b(i am|i'm|my diet is|i eat)\s+(?:a\s+)?non[- ]?veg(?:etarian)?\b/.test(text)) {
    diet = "nonveg";
  } else if (/\b(i am|i'm|my diet is|i eat)\s+(?:a\s+)?eggetarian\b/.test(text)) {
    diet = "eggetarian";
  } else if (/\b(i am|i'm|my diet is|i eat)\s+(?:a\s+)?jain\b/.test(text)) {
    diet = "jain";
  } else if (/\b(i am|i'm|my diet is|i eat)\s+(?:a\s+)?vegetarian\b|\b(i am|i'm)\s+veg\b/.test(text)) {
    diet = "veg";
  }

  const budgetMatch = text.match(
    /(?:under|below|less than|within|budget(?: of)?|max(?:imum)?)\s*(?:₹|rs\.?\s*)?(\d{2,5})/i
  );
  const etaMatch =
    text.match(/(?:arrive|arrives|arriving)(?:\s+in)?\s+(\d{1,3})\s*(?:min|mins|minutes)\b/i) ??
    text.match(/(?:delivery\s+within|within)\s+(\d{1,3})\s*(?:min|mins|minutes)\b/i);

  const result: EffectiveConstraints = {};
  if (diet) result.diet = normalizeDiet(diet);
  if (found.length) result.exclude_allergens = normalizeAllergens(found);
  if (budgetMatch) result.max_total = Number(budgetMatch[1]);
  if (etaMatch) result.max_eta_minutes = Number(etaMatch[1]);
  return result;
}

export function isShortAffirmative(value: string): boolean {
  return /^(yes|yes place it|confirm|haan|haan order karo|place order)$/i.test(value.trim().replace(/[.!]+$/, ""));
}

export function isShortNegative(value: string): boolean {
  return /^(no|no thanks|cancel|don't place it|do not place it|nahi)$/i.test(value.trim().replace(/[.!]+$/, ""));
}
