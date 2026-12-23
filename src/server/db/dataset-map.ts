// Dataset v1 mapping. Source fields are confirmed from README and JSON.
  // TODO: update only if a new dataset version changes these source fields.
export const SUPPORTED_CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"] as const;
export type SupportedCity = (typeof SUPPORTED_CITIES)[number];
export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type VegType = "veg" | "egg" | "nonveg";

export function normalizeCity(input: string): string {
  const value = input.trim().toLowerCase();
  if (value === "bangalore" || value === "bengaluru") return "Bengaluru";
  return SUPPORTED_CITIES.find((city) => city.toLowerCase() === value) ?? input.trim();
}

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: "peanuts", groundnut: "peanuts", peanuts: "peanuts",
  tree_nut: "tree_nut", treenut: "tree_nut", "tree nut": "tree_nut",
  gluten: "gluten", soy: "soy", dairy: "dairy", egg: "egg",
  shellfish: "shellfish", fish: "fish", sesame: "sesame"
};

export function normalizeAllergen(value: string): string[] {
  const key = value.trim().toLowerCase().replace(/\s+/g, " ");
  if (key === "nuts" || key === "all nuts") return ["peanuts", "tree_nut"];
  return [ALLERGEN_ALIASES[key] ?? key.replace(/\s+/g, "_")];
}

export function normalizeAllergens(values: string[] | null | undefined): string[] {
  return [...new Set((values ?? []).flatMap(normalizeAllergen))].sort();
}

export function normalizeDiet(value: string): Diet {
  const normalized = value.trim().toLowerCase().replace("-", "");
  if (normalized === "veg" || normalized === "vegetarian") return "veg";
  if (normalized === "jain") return "jain";
  if (normalized === "eggetarian") return "eggetarian";
  if (normalized === "nonveg" || normalized === "nonvegetarian") return "nonveg";
  throw new Error(`Unsupported diet value: ${value}`);
}

export type DatasetRestaurant = {
  id: string; name: string; city: string; cuisine: string; description?: string;
  lat: number; lng: number; rating: number; open_hours: string; is_open: boolean; price_band: number;
};
export type DatasetDish = {
  id: string; restaurant_id: string; name: string; veg_type: VegType; jain_friendly: boolean;
  spice_level: number; allergens: string[]; price: number; prep_minutes: number; rating: number;
};

export function parseOpenHours(input: string): { startMinutes: number; endMinutes: number } {
  const match = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(input);
  if (!match) throw new Error(`Invalid open_hours value: ${input}`);
  const [, sh, sm, eh, em] = match;
  const startMinutes = Number(sh) * 60 + Number(sm);
  const endMinutes = Number(eh) * 60 + Number(em);
  if (Number(sh) > 23 || Number(eh) > 23 || Number(sm) > 59 || Number(em) > 59 || startMinutes === endMinutes) {
    throw new Error(`Invalid open_hours value: ${input}`);
  }
  return { startMinutes, endMinutes };
}

function evaluationAwareNow(): Date {
  if (process.env.NODE_ENV !== "production" && process.env.EVAL_NOW) {
    const fixed = new Date(process.env.EVAL_NOW);
    if (Number.isFinite(fixed.getTime())) return fixed;
  }
  return new Date();
}

export function restaurantIsOpenNow(
  restaurant: Pick<DatasetRestaurant, "is_open" | "open_hours">,
  now = evaluationAwareNow()
): boolean {
  if (!restaurant.is_open) return false;
  let hours: { startMinutes: number; endMinutes: number };
  try { hours = parseOpenHours(restaurant.open_hours); } catch { return false; }
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const current = hour * 60 + minute;
  return hours.startMinutes < hours.endMinutes
    ? current >= hours.startMinutes && current < hours.endMinutes
    : current >= hours.startMinutes || current < hours.endMinutes;
}

export function isDishAllowedByDiet(vegType: VegType, jainFriendly: boolean, diet: Diet): boolean {
  if (diet === "jain") return vegType === "veg" && jainFriendly;
  if (diet === "veg") return vegType === "veg";
  if (diet === "eggetarian") return vegType === "veg" || vegType === "egg";
  return true;
}
