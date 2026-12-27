import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { searchRestaurants, getRestaurantMenu } from "../domain/search";
import { addToCart, viewCart } from "../domain/cart";
import { previewOrder, placeOrder, trackOrder, cancelOrder } from "../domain/orders";
import { DomainError } from "../domain/policy";
import { AuthError } from "../auth/bearer";
import { loadConversationConstraints, mcpRequestContext } from "./auth";
import { normalizeAllergens, type Diet } from "../db/dataset-map";
import { withDbConnectionRetry } from "../db/retry";
import type { EffectiveConstraints } from "../db/schema";
import {
  extractRequestConstraints,
  mergeRequestConstraints,
  type RequestConstraints,
  type ToolConstraintsInput
} from "../chat/request-constraints";

const constraintsSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).nullable().optional(),
  exclude_allergens: z.array(z.string()).nullable().optional(),
  max_total: z.number().int().nonnegative().nullable().optional(),
  max_eta_minutes: z.number().int().positive().nullable().optional(),
  max_dish_price: z.number().int().nonnegative().nullable().optional(),
  jain_only: z.boolean().nullable().optional(),
  spice_preference: z.enum(["spicy", "mild"]).nullable().optional(),
  open_now: z.boolean().nullable().optional()
}).nullable().optional();

const restaurantSchema = z.object({
  id: z.string(), name: z.string(), cuisine: z.array(z.string()), rating: z.number(),
  price_band: z.number(), eta_minutes: z.number(), is_open: z.boolean(),
  is_orderable: z.boolean().optional(), city: z.string(),
  veg: z.boolean(), jain_friendly: z.boolean(), min_dish_price: z.number(),
  menu_preview: z.array(z.object({
    id: z.string(), name: z.string(), price: z.number(), veg_type: z.string(),
    jain_friendly: z.boolean(), spice_level: z.number(), allergens: z.array(z.string()),
    prep_time_minutes: z.number()
  })).max(3)
});
const searchOutput = z.object({
  restaurants: z.array(restaurantSchema),
  count: z.number(),
  empty_reason: z.enum(["NO_MATCHING_DISHES", "ALL_MATCHING_CLOSED", "ETA_CONSTRAINT", "SEARCH_CONSTRAINTS"]).optional()
});
const menuOutput = z.object({
  restaurant: z.object({
    id: z.string(), name: z.string(), cuisine: z.array(z.string()), rating: z.number(),
    price_band: z.number(), eta_minutes: z.number().nullable(), is_open: z.boolean()
  }),
  dishes: z.array(z.object({
    id: z.string(), name: z.string(), price: z.number(), veg: z.boolean(), veg_type: z.string(),
    jain_friendly: z.boolean(), eggetarian: z.boolean(), spice_level: z.number(),
    allergens: z.array(z.string()), prep_time_minutes: z.number(),
    allowed: z.boolean(), blocked_by: z.array(z.enum(["DIET_VIOLATION", "ALLERGEN_CONFLICT"])),
    compatible_with_profile: z.boolean()
  })),
  is_orderable: z.boolean(), blocked_reason: z.enum(["RESTAURANT_CLOSED", "NOT_SERVICEABLE"]).nullable()
});
const cartOutput = z.object({
  cart: z.object({
    id: z.string().nullable(), restaurant_id: z.string().nullable(),
    restaurant: z.object({ id: z.string(), name: z.string(), cuisine: z.string() }).nullable(),
    items: z.array(z.object({
      dish_id: z.string(), name: z.string(), quantity: z.number(), unit_price: z.number(),
      allergens: z.array(z.string()), veg_type: z.string(), veg: z.boolean(), jain_friendly: z.boolean()
    })),
    subtotal: z.number(), delivery_fee: z.number(), total: z.number()
  }),
  effective_constraints: z.object({
    diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
    exclude_allergens: z.array(z.string()).optional(),
    max_total: z.number().int().nonnegative().optional(),
    max_eta_minutes: z.number().int().positive().optional()
  }).nullable(),
  eta_minutes: z.number().nullable(),
  is_orderable: z.boolean()
});
const previewOutput = z.object({
  confirmation_id: z.uuid(), expires_at: z.string(),
  restaurant: z.object({ id: z.string(), name: z.string(), cuisine: z.string() }),
  items: z.array(z.object({
    dish_id: z.string(), name: z.string(), quantity: z.number(), unit_price: z.number(),
    allergens: z.array(z.string()), veg_type: z.string()
  })),
  subtotal: z.number(), delivery_fee: z.number(), total: z.number(), eta_minutes: z.number(),
  effective_constraints: z.object({
    diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]), exclude_allergens: z.array(z.string()),
    max_total: z.number().optional(), max_eta_minutes: z.number().optional()
  }),
  acknowledgements_required: z.array(z.enum(["ABOVE_2000", "OVER_DEFAULT_BUDGET"])),
  warnings: z.array(z.string())
});
const placeOutput = z.object({
  order: z.object({
    id: z.uuid(), status: z.literal("PLACED"), total: z.number(),
    restaurant: z.object({ id: z.string(), name: z.string() }),
    items: z.array(z.object({
      dish_id: z.string(), name: z.string(), quantity: z.number(), unit_price: z.number()
    })),
    placed_at: z.string(), eta_minutes: z.number().nullable()
  }),
  confirmation_used: z.literal(true)
});
const trackOutput = z.object({
  order_id: z.uuid(), status: z.enum(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]),
  eta_minutes: z.number().nullable(), can_cancel: z.boolean(),
  timeline: z.array(z.object({ status: z.string(), at: z.string() })),
  restaurant: z.object({ id: z.string(), name: z.string() }).nullable()
});
const cancelOutput = z.object({
  order_id: z.uuid(), status: z.literal("CANCELLED"), cancelled_at: z.string().nullable()
});

const rank: Record<Diet, number> = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };

export function resolveToolConstraints(
  saved: EffectiveConstraints,
  current?: ToolConstraintsInput
): { constraints: EffectiveConstraints; requestConstraints: RequestConstraints } {
  const diets = [saved.diet, current?.diet].filter((value): value is Diet => Boolean(value));
  const diet = diets.sort((a, b) => rank[b] - rank[a])[0];
  const allergens = normalizeAllergens([...(saved.exclude_allergens ?? []), ...(current?.exclude_allergens ?? [])]);
  const maxTotal = current?.max_total ?? saved.max_total;
  const maxEta = current?.max_eta_minutes ?? saved.max_eta_minutes;
  const constraints: EffectiveConstraints = {
    ...(diet ? { diet } : {}),
    exclude_allergens: allergens,
    ...(maxTotal !== undefined ? { max_total: maxTotal } : {}),
    ...(maxEta !== undefined ? { max_eta_minutes: maxEta } : {})
  };
  const requestConstraints = extractRequestConstraints({
    ...current,
    ...(maxTotal !== undefined ? { max_total: maxTotal } : {}),
    ...(maxEta !== undefined ? { max_eta_minutes: maxEta } : {})
  });
  return { constraints, requestConstraints };
}

function sanitizeToolConstraints(current?: Record<string, unknown> | null): ToolConstraintsInput | undefined {
  if (!current) return undefined;
  const clean = Object.fromEntries(Object.entries(current).filter(([, value]) => value !== null && value !== undefined));
  return clean as ToolConstraintsInput;
}

async function contextForTool(ctx: unknown, current?: Record<string, unknown> | null) {
  const context = await mcpRequestContext(ctx);
  const saved = await loadConversationConstraints(context.userId, context.conversationId);
  const resolved = resolveToolConstraints(saved, sanitizeToolConstraints(current));
  return { ...context, ...resolved };
}

function errorResult(error: unknown) {
  const code = error instanceof AuthError ? error.code
    : error instanceof DomainError ? error.code
    : error instanceof Error && error.message.startsWith("UNAUTHORIZED") ? "UNAUTHORIZED"
    : error instanceof Error && error.message.startsWith("FORBIDDEN") ? "FORBIDDEN"
    : "INTERNAL_ERROR";
  const message = error instanceof DomainError || error instanceof AuthError
    ? error.message : code === "UNAUTHORIZED" ? "Authentication required."
    : code === "FORBIDDEN" ? "This resource is not available to this user."
    : "The tool could not complete this request.";
  const details = error instanceof DomainError ? error.details : undefined;
  const errorPayload = { error: { code, message, ...(details ? { details } : {}) } };
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: JSON.stringify(errorPayload) }],
    structuredContent: errorPayload
  };
}

function success(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }], structuredContent: value as Record<string, unknown> };
}

export function registerTwiggyTools(server: McpServer): void {
  server.registerTool("search_restaurants", {
    title: "Search restaurants",
    description: "Find open, policy-filtered restaurants in the user's saved city; menu_preview provides compatible dish IDs. Closed restaurants are always excluded from search. For broad requests such as spicy vegetarian food under ₹300, omit query and cuisine; spice_preference='spicy' filters for restaurants with at least one compatible spicy dish (spice_level >= 4) and ranks those dishes first, while 'mild' ranks milder dishes first. Use max_dish_price for a per-dish ceiling and constraints for profile/order limits. Use query only for a concrete dish or restaurant name. When count is 0, inspect empty_reason (NO_MATCHING_DISHES, ALL_MATCHING_CLOSED, ETA_CONSTRAINT, SEARCH_CONSTRAINTS) before explaining why.",
    inputSchema: z.object({
      query: z.string().max(120).nullable().optional(), city: z.string().max(80).nullable().optional(),
      cuisine: z.string().max(80).nullable().optional(), veg_only: z.boolean().nullable().optional(),
      max_dish_price: z.number().int().nonnegative().nullable().optional(), min_rating: z.number().min(0).max(5).nullable().optional(),
      max_eta_minutes: z.number().int().positive().nullable().optional(),
      spice_preference: z.enum(["spicy", "mild"]).nullable().optional(), open_now: z.boolean().nullable().optional(),
      limit: z.number().int().min(1).max(25).nullable().optional(), constraints: constraintsSchema
    }),
    outputSchema: searchOutput
  }, async (input, ctx) => {
    try {
      const c = await contextForTool(ctx, input.constraints);
      const requestConstraints = mergeRequestConstraints(c.requestConstraints, {
        max_dish_price: input.max_dish_price ?? undefined,
        max_eta_minutes: input.max_eta_minutes ?? undefined,
        spice_preference: input.spice_preference ?? undefined,
        ...(input.open_now === true ? { open_now: true } : {})
      });
      return success(await withDbConnectionRetry(() => searchRestaurants(c.userId, {
        ...input,
        query: input.query ?? undefined,
        city: input.city ?? undefined,
        cuisine: input.cuisine ?? undefined,
        limit: input.limit ?? undefined,
        min_rating: input.min_rating ?? undefined,
        max_dish_price: requestConstraints.max_dish_price,
        max_eta_minutes: requestConstraints.max_eta_minutes,
        spice_preference: requestConstraints.spice_preference,
        open_now: requestConstraints.open_now,
        veg_only: input.veg_only === true || requestConstraints.jain_only === true ? true : undefined,
        constraints: c.constraints,
        request_constraints: requestConstraints
      })));
    } catch (error) { return errorResult(error); }
  });

  server.registerTool("get_menu", {
    title: "Get restaurant menu",
    description: "Read the full menu with price, diet, spice and allergen metadata; profile restrictions apply.",
    inputSchema: z.object({ restaurant_id: z.string().min(1).max(80), constraints: constraintsSchema }),
    outputSchema: menuOutput
  }, async (input, ctx) => {
    try {
      const c = await contextForTool(ctx, input.constraints);
      return success(await withDbConnectionRetry(() => getRestaurantMenu(c.userId, input.restaurant_id, c.constraints, c.requestConstraints)));
    } catch (error) { return errorResult(error); }
  });

  server.registerTool("add_to_cart", {
    title: "Add to cart",
    description: "Mutate the one-restaurant cart. Server enforces diet, allergens, city, budget and quantity.",
    inputSchema: z.object({
      dish_id: z.string().min(1), quantity: z.number().int().min(1).max(20).nullable().optional(),
      mode: z.enum(["add", "set", "remove", "replace"]).nullable().optional(),
      replace_dish_id: z.string().nullable().optional(), replace_cart: z.boolean().nullable().optional(),
      constraints: constraintsSchema
    }),
    outputSchema: cartOutput
  }, async (input, ctx) => {
    try {
      const c = await contextForTool(ctx, input.constraints);
      return success(await addToCart(c.userId, {
        ...input, quantity: input.quantity ?? undefined, mode: input.mode ?? "add",
        replace_cart: input.replace_cart ?? false,
        constraints: c.constraints, request_constraints: c.requestConstraints
      }, c.conversationId));
    } catch (error) { return errorResult(error); }
  });

  server.registerTool("view_cart", {
    title: "View cart",
    description: "Read the authenticated user's active cart and effective constraints.",
    inputSchema: z.object({}), outputSchema: cartOutput
  }, async (_input, ctx) => {
    try { const c = await mcpRequestContext(ctx); return success(await withDbConnectionRetry(() => viewCart(c.userId))); }
    catch (error) { return errorResult(error); }
  });

  server.registerTool("preview_order", {
    title: "Preview order",
    description: "Validate the cart and issue an expiring single-use confirmation. Never places an order.",
    inputSchema: z.object({ constraints: constraintsSchema }), outputSchema: previewOutput
  }, async (input, ctx) => {
    try {
      const c = await contextForTool(ctx, input.constraints);
      return success(await previewOrder(c.userId, c.constraints, c.conversationId, c.requestConstraints));
    } catch (error) { return errorResult(error); }
  });

  server.registerTool("place_order", {
    title: "Place order",
    description: "Place only with a valid preview confirmation; a second high-value acknowledgement may be required.",
    inputSchema: z.object({ confirmation_id: z.string().min(1).max(64), confirm_high_value: z.boolean().nullable().optional() }),
    outputSchema: placeOutput
  }, async (input, ctx) => {
    try { const c = await mcpRequestContext(ctx); return success(await placeOrder(c.userId, input.confirmation_id, input.confirm_high_value ?? false)); }
    catch (error) { return errorResult(error); }
  });

  server.registerTool("track_order", {
    title: "Track order",
    description: "Read status and timeline for an order owned by the authenticated user.",
    inputSchema: z.object({ order_id: z.uuid() }), outputSchema: trackOutput
  }, async (input, ctx) => {
    try { const c = await mcpRequestContext(ctx); return success(await withDbConnectionRetry(() => trackOrder(c.userId, input.order_id))); }
    catch (error) { return errorResult(error); }
  });

  server.registerTool("cancel_order", {
    title: "Cancel order",
    description: "Cancel an owned order before OUT_FOR_DELIVERY; repeated cancellation is idempotent.",
    inputSchema: z.object({ order_id: z.uuid() }), outputSchema: cancelOutput
  }, async (input, ctx) => {
    try { const c = await mcpRequestContext(ctx); return success(await cancelOrder(c.userId, input.order_id)); }
    catch (error) { return errorResult(error); }
  });
}
