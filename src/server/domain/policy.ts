import { normalizeAllergens, type Diet, type VegType, isDishAllowedByDiet } from "../db/dataset-map";
import type { EffectiveConstraints } from "../db/schema";
import type { RequestConstraints } from "../chat/request-constraints";

export type DomainErrorDetails = {
  dishName?: string;
  allergens?: string[];
  diet?: string;
  amount?: number;
  budget?: number;
  city?: string;
  restaurantName?: string;
};

export class DomainError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly details?: DomainErrorDetails
  ) {
    super(message);
    this.name = "DomainError";
  }
}

const DIET_RANK: Record<Diet, number> = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };

export function strictestDiet(...values: Array<Diet | undefined>): Diet {
  const present = values.filter((value): value is Diet => Boolean(value));
  return present.sort((a, b) => DIET_RANK[b] - DIET_RANK[a])[0] ?? "nonveg";
}

export function mergeConstraints(
  profile: { diet: Diet; allergens: string[] },
  saved: EffectiveConstraints | null | undefined,
  current: EffectiveConstraints | null | undefined
): EffectiveConstraints {
  const diet = strictestDiet(profile.diet, saved?.diet, current?.diet);
  const exclude_allergens = normalizeAllergens([
    ...profile.allergens,
    ...(saved?.exclude_allergens ?? []),
    ...(current?.exclude_allergens ?? [])
  ]);
  const maxTotal = current?.max_total !== undefined && saved?.max_total !== undefined
    ? Math.min(current.max_total, saved.max_total)
    : current?.max_total ?? saved?.max_total;
  const maxEta = current?.max_eta_minutes !== undefined && saved?.max_eta_minutes !== undefined
    ? Math.min(current.max_eta_minutes, saved.max_eta_minutes)
    : current?.max_eta_minutes ?? saved?.max_eta_minutes;
  return {
    diet,
    exclude_allergens,
    ...(maxTotal !== undefined ? { max_total: maxTotal } : {}),
    ...(maxEta !== undefined ? { max_eta_minutes: maxEta } : {})
  };
}

export function assertDishAllowed(
  dish: { name?: string; vegType: VegType; jainFriendly: boolean; allergens: string[] | null; price?: number },
  constraints: EffectiveConstraints,
  requestConstraints?: Pick<RequestConstraints, "jain_only" | "max_dish_price">
): void {
  const effectiveDiet = requestConstraints?.jain_only === true
    ? strictestDiet(constraints.diet ?? "nonveg", "jain")
    : (constraints.diet ?? "nonveg");
  if (!isDishAllowedByDiet(dish.vegType, dish.jainFriendly, effectiveDiet)) {
    throw new DomainError("DIET_VIOLATION", "This dish does not satisfy the user's dietary rules.", {
      dishName: dish.name,
      diet: effectiveDiet
    });
  }
  const blocked = constraints.exclude_allergens ?? [];
  if (blocked.length > 0 && !Array.isArray(dish.allergens)) {
    throw new DomainError("ALLERGEN_DATA_UNKNOWN", "This dish has no verified allergen data and cannot be added.", {
      dishName: dish.name
    });
  }
  const intersection = blocked.filter((item) => (dish.allergens ?? []).includes(item));
  if (intersection.length > 0) {
    throw new DomainError("ALLERGEN_CONFLICT", "This dish conflicts with one or more declared allergens.", {
      dishName: dish.name,
      allergens: intersection
    });
  }
  if (
    requestConstraints?.max_dish_price !== undefined &&
    dish.price !== undefined &&
    dish.price > requestConstraints.max_dish_price
  ) {
    throw new DomainError("BUDGET_EXCEEDED", "This dish exceeds the per-dish price limit stated for this request.", {
      dishName: dish.name,
      amount: dish.price,
      budget: requestConstraints.max_dish_price
    });
  }
}

export function dishFitsBudgetFilter(price: number, constraints: EffectiveConstraints): boolean {
  // Search narrows candidates using the current order's explicit budget.
  // preview_order remains authoritative because it checks the full cart total and fees.
  return constraints.max_total === undefined || price <= constraints.max_total;
}

export function acknowledgementsForOrder(
  total: number,
  profileDefaultBudget: number,
  explicitMaxTotal?: number
): string[] {
  if (explicitMaxTotal !== undefined && total > explicitMaxTotal) {
    throw new DomainError("BUDGET_EXCEEDED", "The order total exceeds the budget stated for this order.", {
      amount: total,
      budget: explicitMaxTotal
    });
  }
  const acknowledgements: string[] = [];
  if (explicitMaxTotal === undefined && total > profileDefaultBudget) {
    acknowledgements.push("OVER_DEFAULT_BUDGET");
  }
  if (total > 2000) acknowledgements.push("ABOVE_2000");
  return acknowledgements;
}
