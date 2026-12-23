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

/** Match a dish query against the whole name or all meaningful query tokens. */
export function matchesDishQuery(dishName: string, query: string): boolean {
  const normalizedName = normalizeSearchText(dishName);
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return false;
  if (normalizedName.includes(normalizedQuery)) return true;
  const tokens = normalizedQuery.split(/\s+/).filter(token => token.length > 2);
  return tokens.length > 0 && tokens.every(token => normalizedName.includes(token));
}

/** Return a small request-relevant preview; the cart mutation still rechecks every rule. */
export function buildSearchMenuPreview<T extends SearchDishCandidate>(
  dishes: T[],
  query: string | undefined,
  limit = 4
): T[] {
  const safeLimit = Math.max(1, Math.min(Math.floor(limit), 6));
  return [...dishes]
    .sort((left, right) => {
      const leftMatches = query ? matchesDishQuery(left.name, query) : false;
      const rightMatches = query ? matchesDishQuery(right.name, query) : false;
      if (leftMatches !== rightMatches) return Number(rightMatches) - Number(leftMatches);
      return left.price - right.price || left.name.localeCompare(right.name);
    })
    .slice(0, safeLimit);
}
