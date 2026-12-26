export type SearchDishCandidate = {
  id: string;
  name: string;
  price: number;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  prepMinutes: number;
};

function normalizeSearchText(value: string): string {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

const BROAD_INTENT_WORDS = new Set([
  "a", "an", "and", "anything", "at", "available", "best", "below", "budget", "city",
  "dinner", "dish", "dishes", "fastest", "find", "food", "foods", "for", "free",
  "friendly", "from", "give", "healthy", "hot", "hyderabad", "in", "jain", "less",
  "lunch", "mild", "meal", "meals", "medium", "my", "nearby", "no", "nonveg", "now",
  "open", "option", "options", "peanut", "peanuts", "groundnut", "groundnuts",
  "quickest", "show", "something", "the", "today", "under", "veg", "vegan", "vegetarian",
  "within", "without", "spice", "spicy", "min", "mins", "minute", "minutes",
  "hr", "hrs", "hour", "hours", "sec", "secs", "second", "seconds",
  "mein", "me", "kuch", "chahiye", "bilkul", "nahi", "nahin", "hai", "ho",
  "mujhe", "karo", "kar", "do", "aur", "ek", "portion", "add", "cart",
  "please", "search", "suitable", "batao", "bata",
  "restaurant", "restaurants", "quick", "fast", "cheap", "affordable",
  "rupees", "rupee", "rs", "max", "maximum", "delivery", "arrive", "arrives",
  "arriving", "order", "total"
]);

export function normalizeDishSearchQuery(query?: string): string | undefined {
  if (!query?.trim()) return undefined;
  const tokens = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  const specific = tokens.filter(token =>
    !BROAD_INTENT_WORDS.has(token) && !/^\d+$/.test(token) && token.length > 2
  );
  return specific.length ? specific.join(" ") : undefined;
}

export function isBroadCuisineLabel(value?: string): boolean {
  if (!value?.trim()) return true;
  const tokens = normalizeSearchText(value).split(/\s+/).filter(Boolean);
  return tokens.length === 0 || tokens.every(token => BROAD_INTENT_WORDS.has(token));
}

export function matchesDishQuery(dishName: string, query: string): boolean {
  const normalizedName = normalizeSearchText(dishName);
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return false;
  if (normalizedName.includes(normalizedQuery)) return true;
  const tokens = normalizedQuery.split(/\s+/).filter(token => token.length > 2);
  return tokens.length > 0 && tokens.every(token => normalizedName.includes(token));
}

export function isSpicyDish(spiceLevel: number): boolean {
  return Number.isFinite(spiceLevel) && spiceLevel >= 2;
}

export function buildSearchMenuPreview<T extends SearchDishCandidate>(
  dishes: T[],
  query: string | undefined,
  limit = 4,
  spicePreference?: "spicy" | "mild"
): T[] {
  const safeLimit = Math.max(1, Math.min(Math.floor(limit), 6));
  return [...dishes].sort((left, right) => {
    const leftMatches = query ? matchesDishQuery(left.name, query) : false;
    const rightMatches = query ? matchesDishQuery(right.name, query) : false;
    if (leftMatches !== rightMatches) return Number(rightMatches) - Number(leftMatches);
    if (spicePreference === "spicy" && left.spiceLevel !== right.spiceLevel) return right.spiceLevel - left.spiceLevel;
    if (spicePreference === "mild" && left.spiceLevel !== right.spiceLevel) return left.spiceLevel - right.spiceLevel;
    return left.price - right.price || left.name.localeCompare(right.name);
  }).slice(0, safeLimit);
}
