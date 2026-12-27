import { normalizeAllergens, type Diet } from "../db/dataset-map";
import type { EffectiveConstraints } from "../db/schema";
import type { ParsedChatConstraints } from "./constraint-parser";
import { shouldCarryForwardLimit, type ClarificationContext } from "./clarification-state";

export type SpicePreference = "spicy" | "mild";

/**
 * Request-scoped constraints apply only to tool executions within the current turn.
 * They are intentionally separate from persisted profile/conversation restrictions
 * (`EffectiveConstraints`) so filters like `jain_only`, `max_dish_price`,
 * `spice_preference`, and `open_now` never mutate saved profile diet or bleed into
 * later unrelated requests.
 */
export type RequestConstraints = {
  max_total?: number;
  max_eta_minutes?: number;
  max_dish_price?: number;
  jain_only?: boolean;
  spice_preference?: SpicePreference;
  open_now?: boolean;
};

export type ToolConstraintsInput = EffectiveConstraints & {
  max_dish_price?: number;
  jain_only?: boolean;
  spice_preference?: SpicePreference;
  open_now?: boolean;
};

const DIET_RANK: Record<string, number> = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };

function minNonNegative(a: unknown, b: unknown): number | undefined {
  const va = typeof a === "number" && Number.isFinite(a) && a >= 0 ? Math.trunc(a) : undefined;
  const vb = typeof b === "number" && Number.isFinite(b) && b >= 0 ? Math.trunc(b) : undefined;
  if (va !== undefined && vb !== undefined) return Math.min(va, vb);
  return va ?? vb;
}

function minPositive(a: unknown, b: unknown): number | undefined {
  const va = typeof a === "number" && Number.isFinite(a) && a > 0 ? Math.trunc(a) : undefined;
  const vb = typeof b === "number" && Number.isFinite(b) && b > 0 ? Math.trunc(b) : undefined;
  if (va !== undefined && vb !== undefined) return Math.min(va, vb);
  return va ?? vb;
}

export function extractRequestConstraints(
  parsed: ParsedChatConstraints | ToolConstraintsInput | null | undefined
): RequestConstraints {
  if (!parsed) return {};
  const result: RequestConstraints = {};
  const maxTotal = minNonNegative(parsed.max_total, undefined);
  const maxEta = minPositive(parsed.max_eta_minutes, undefined);
  const maxDishPrice = minNonNegative(parsed.max_dish_price, undefined);
  if (maxTotal !== undefined) result.max_total = maxTotal;
  if (maxEta !== undefined) result.max_eta_minutes = maxEta;
  if (maxDishPrice !== undefined) result.max_dish_price = maxDishPrice;
  if (parsed.jain_only === true) result.jain_only = true;
  if (parsed.spice_preference === "spicy" || parsed.spice_preference === "mild") {
    result.spice_preference = parsed.spice_preference;
  }
  if (parsed.open_now === true) result.open_now = true;
  return result;
}

export function mergeRequestConstraints(
  server: RequestConstraints | null | undefined,
  supplied: RequestConstraints | null | undefined
): RequestConstraints {
  const result: RequestConstraints = {};
  const maxTotal = minNonNegative(server?.max_total, supplied?.max_total);
  const maxEta = minPositive(server?.max_eta_minutes, supplied?.max_eta_minutes);
  const maxDishPrice = minNonNegative(server?.max_dish_price, supplied?.max_dish_price);
  if (maxTotal !== undefined) result.max_total = maxTotal;
  if (maxEta !== undefined) result.max_eta_minutes = maxEta;
  if (maxDishPrice !== undefined) result.max_dish_price = maxDishPrice;
  if (server?.jain_only === true || supplied?.jain_only === true) result.jain_only = true;
  const spice = server?.spice_preference ?? supplied?.spice_preference;
  if (spice === "spicy" || spice === "mild") result.spice_preference = spice;
  if (server?.open_now === true || supplied?.open_now === true) result.open_now = true;
  return result;
}

export function combineConversationConstraints(
  profile: { diet: string; allergens: string[] },
  previous: EffectiveConstraints,
  current: EffectiveConstraints,
  options: { clarification?: ClarificationContext | null } = {}
): EffectiveConstraints {
  const diets = [profile.diet, previous.diet, current.diet].filter((item): item is string => Boolean(item));
  const diet = diets.sort((a, b) => (DIET_RANK[b] ?? 0) - (DIET_RANK[a] ?? 0))[0] as Diet | undefined;
  const carryBudget = shouldCarryForwardLimit(options.clarification ?? null, "max_total");
  const carryEta = shouldCarryForwardLimit(options.clarification ?? null, "max_eta_minutes");
  const maxTotal = current.max_total !== undefined
    ? current.max_total
    : carryBudget ? previous.max_total : undefined;
  const maxEta = current.max_eta_minutes !== undefined
    ? current.max_eta_minutes
    : carryEta ? previous.max_eta_minutes : undefined;
  return {
    ...(diet ? { diet } : {}),
    exclude_allergens: normalizeAllergens([
      ...profile.allergens,
      ...(previous.exclude_allergens ?? []),
      ...(current.exclude_allergens ?? [])
    ]),
    ...(maxTotal !== undefined ? { max_total: maxTotal } : {}),
    ...(maxEta !== undefined ? { max_eta_minutes: maxEta } : {})
  };
}

/** Preserve request-only filters for a typed follow-up; explicit new values replace old ones. */
export function requestConstraintsForFollowUp(
  clarification: ClarificationContext | null,
  current: RequestConstraints
): RequestConstraints {
  if (!clarification || clarification.type === "other") return current;
  return { ...(clarification.requestConstraints ?? {}), ...current };
}

export function injectServerConstraintsIntoArgs(
  toolName: string,
  args: Record<string, unknown>,
  persistedConstraints: EffectiveConstraints,
  requestConstraints: RequestConstraints
): Record<string, unknown> {
  const rawConstraints = args.constraints && typeof args.constraints === "object"
    ? { ...(args.constraints as Record<string, unknown>) }
    : {};
  // Some providers emit explicit nulls for optional numeric fields. Zod tool
  // schemas use optional numbers, not nullable numbers, so strip nulls before
  // forwarding the call rather than turning an otherwise valid tool call into 400.
  for (const [key, value] of Object.entries(rawConstraints)) {
    if (value === null || value === undefined) delete rawConstraints[key];
  }
  const modelAllergens = Array.isArray(rawConstraints.exclude_allergens)
    ? rawConstraints.exclude_allergens.filter((item): item is string => typeof item === "string")
    : [];
  const mergedAllergens = normalizeAllergens([
    ...(persistedConstraints.exclude_allergens ?? []),
    ...modelAllergens
  ]);

  const serverMaxTotal = minNonNegative(persistedConstraints.max_total, requestConstraints.max_total);
  const maxTotal = minNonNegative(serverMaxTotal, rawConstraints.max_total);
  const serverMaxEta = minPositive(persistedConstraints.max_eta_minutes, requestConstraints.max_eta_minutes);
  const maxEta = minPositive(serverMaxEta, toolName === "search_restaurants"
    ? minPositive(rawConstraints.max_eta_minutes, args.max_eta_minutes)
    : rawConstraints.max_eta_minutes);
  const maxDishPrice = minNonNegative(
    requestConstraints.max_dish_price,
    toolName === "search_restaurants"
      ? minNonNegative(rawConstraints.max_dish_price, args.max_dish_price)
      : rawConstraints.max_dish_price
  );
  const jainOnly = requestConstraints.jain_only === true || rawConstraints.jain_only === true;
  const spicePreference = requestConstraints.spice_preference
    ?? (toolName === "search_restaurants" && (args.spice_preference === "spicy" || args.spice_preference === "mild")
      ? args.spice_preference
      : rawConstraints.spice_preference === "spicy" || rawConstraints.spice_preference === "mild"
        ? rawConstraints.spice_preference
        : undefined);
  const openNow = requestConstraints.open_now === true;

  const injectedConstraints: ToolConstraintsInput = {
    ...rawConstraints,
    ...(persistedConstraints.diet ? { diet: persistedConstraints.diet } : {}),
    exclude_allergens: mergedAllergens,
    ...(maxTotal !== undefined ? { max_total: maxTotal } : {}),
    ...(maxEta !== undefined ? { max_eta_minutes: maxEta } : {}),
    ...(maxDishPrice !== undefined ? { max_dish_price: maxDishPrice } : {}),
    ...(jainOnly ? { jain_only: true } : {}),
    ...(spicePreference !== undefined ? { spice_preference: spicePreference } : {}),
    ...(openNow ? { open_now: true } : {})
  };
  if (!jainOnly) delete injectedConstraints.jain_only;
  if (!openNow) delete injectedConstraints.open_now;

  const nextArgs: Record<string, unknown> = { ...args };
  for (const [key, value] of Object.entries(nextArgs)) {
    if (value === null || value === undefined) delete nextArgs[key];
  }
  nextArgs.constraints = injectedConstraints;

  if (toolName === "search_restaurants") {
    if (maxDishPrice !== undefined) nextArgs.max_dish_price = maxDishPrice;
    if (maxEta !== undefined) nextArgs.max_eta_minutes = maxEta;
    if (jainOnly) nextArgs.veg_only = true;
    if (spicePreference !== undefined) nextArgs.spice_preference = spicePreference;
    if (requestConstraints.open_now === true) nextArgs.open_now = true; else delete nextArgs.open_now;
  }

  return nextArgs;
}

export function injectConstraints<T extends Record<string, unknown>>(
  source: T,
  persistedConstraints: EffectiveConstraints,
  requestConstraints: RequestConstraints = {}
): T {
  const protectedTools = new Set(["search_restaurants", "get_menu", "add_to_cart", "preview_order"]);
  return Object.fromEntries(Object.entries(source).map(([name, definition]) => {
    if (!protectedTools.has(name) || !definition || typeof definition !== "object") {
      return [name, definition];
    }
    const tool = definition as {
      execute?: (args: Record<string, unknown>, options?: unknown) => Promise<unknown>;
      [key: string]: unknown;
    };
    if (typeof tool.execute !== "function") return [name, definition];
    const originalExecute = tool.execute;
    return [name, {
      ...tool,
      execute: (args: Record<string, unknown>, options?: unknown) => originalExecute(
        injectServerConstraintsIntoArgs(name, args, persistedConstraints, requestConstraints),
        options
      )
    }];
  })) as T;
}
