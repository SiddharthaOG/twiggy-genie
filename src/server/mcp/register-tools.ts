import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { searchRestaurants, getRestaurantMenu } from "../domain/search";
import { addToCart, viewCart } from "../domain/cart";
import { previewOrder, placeOrder, trackOrder, cancelOrder } from "../domain/orders";
import { DomainError } from "../domain/policy";
import { AuthError } from "../auth/bearer";
import { loadConversationConstraints, mcpRequestContext } from "./auth";
import { normalizeAllergens, type Diet } from "../db/dataset-map";
import type { EffectiveConstraints } from "../db/schema";

const constraintsSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  exclude_allergens: z.array(z.string()).optional(),
  max_total: z.number().int().nonnegative().optional(),
  max_eta_minutes: z.number().int().positive().optional()
}).optional();

const restaurantSchema = z.object({
  id: z.string(), name: z.string(), cuisine: z.array(z.string()), rating: z.number(),
  price_band: z.number(), eta_minutes: z.number(), is_open: z.boolean(), city: z.string(),
  veg: z.boolean(), jain_friendly: z.boolean(), min_dish_price: z.number(),
  menu_preview: z.array(z.object({
    id: z.string(), name: z.string(), price: z.number(), veg_type: z.string(),
    jain_friendly: z.boolean(), spice_level: z.number(), allergens: z.array(z.string()),
    prep_time_minutes: z.number()
  })).max(4)
});
const searchOutput = z.object({ restaurants: z.array(restaurantSchema), count: z.number() });
const menuOutput = z.object({
  restaurant: z.object({
    id: z.string(), name: z.string(), cuisine: z.array(z.string()), rating: z.number(),
    price_band: z.number(), eta_minutes: z.number().nullable(), is_open: z.boolean()
  }),
  dishes: z.array(z.object({
    id: z.string(), name: z.string(), price: z.number(), veg: z.boolean(), veg_type: z.string(),
    jain_friendly: z.boolean(), eggetarian: z.boolean(), spice_level: z.number(),
    allergens: z.array(z.string()), prep_time_minutes: z.number(), compatible_with_profile: z.boolean()
  })),
  is_orderable: z.boolean(), closed_reason: z.string().nullable()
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

async function contextForTool(ctx: unknown, current?: EffectiveConstraints) {
  const context = await mcpRequestContext(ctx);
  const saved = await loadConversationConstraints(context.userId, context.conversationId);
  const diets = [saved.diet, current?.diet].filter((value): value is Diet => Boolean(value));
  const diet = diets.sort((a, b) => rank[b] - rank[a])[0];
  const allergens = normalizeAllergens([...(saved.exclude_allergens ?? []), ...(current?.exclude_allergens ?? [])]);
  return {
    ...context,
    constraints: {
      ...(diet ? { diet } : {}),
      exclude_allergens: allergens,
      ...(current?.max_total !== undefined ? { max_total: current.max_total } : saved.max_total !== undefined ? { max_total: saved.max_total } : {}),
      ...(current?.max_eta_minutes !== undefined ? { max_eta_minutes: current.max_eta_minutes } : saved.max_eta_minutes !== undefined ? { max_eta_minutes: saved.max_eta_minutes } : {})
    } satisfies EffectiveConstraints
  };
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
    description: "Search restaurants and return a compact, policy-filtered menu_preview of up to four dishes per result. Query can match a restaurant, cuisine, or dish name. If the requested dish appears in menu_preview, use its exact dish id and returned metadata directly with add_to_cart; do NOT call get_menu for that same dish. Call get_menu only when the requested dish is absent from the preview or the user asks to browse the full menu. The preview excludes dishes that violate saved diet, allergen, or active budget rules; add_to_cart still rechecks all rules. Pass every restriction the user has stated.",
    inputSchema: z.object({
      query: z.string().max(120).optional(), city: z.string().max(80).optional(),
      cuisine: z.string().max(80).optional(), veg_only: z.boolean().optional(),
      max_dish_price: z.number().int().nonnegative().optional(), min_rating: z.number().min(0).max(5).optional(),
      max_eta_minutes: z.number().int().positive().optional(), open_now: z.boolean().optional(),
      limit: z.number().int().min(1).max(25).optional(), constraints: constraintsSchema
    }),
    outputSchema: searchOutput
  }, async (input, ctx) => {
    try {
      const c = await contextForTool(ctx, input.constraints);
      return success(await searchRestaurants(c.userId, { ...input, constraints: c.constraints }));
    } catch (error) { return errorResult(error); }
  });

  server.registerTool("get_menu", {
    title: "Get restaurant menu",
    description: "Get structured menu details with price, diet, spice and allergen metadata. Descriptions are excluded. Pass every restriction the user has stated.",
    inputSchema: z.object({ restaurant_id: z.string().min(1).max(80), constraints: constraintsSchema }),
    outputSchema: menuOutput
  }, async (input, ctx) => {
    try {
      const c = await contextForTool(ctx, input.constraints);
      return success(await getRestaurantMenu(c.userId, input.restaurant_id, c.constraints));
    } catch (error) { return errorResult(error); }
  });

  server.registerTool("add_to_cart", {
    title: "Add to cart",
    description: "Add, set, remove or replace a dish. Policy checks run in code on every mutation. One restaurant per cart. Pass every restriction the user has stated.",
    inputSchema: z.object({
      dish_id: z.string().min(1), quantity: z.number().int().min(1).max(20).optional(),
      mode: z.enum(["add", "set", "remove", "replace"]).default("add"),
      replace_dish_id: z.string().nullable().optional(), replace_cart: z.boolean().default(false),
      constraints: constraintsSchema
    }),
    outputSchema: cartOutput
  }, async (input, ctx) => {
    try {
      const c = await contextForTool(ctx, input.constraints);
      return success(await addToCart(c.userId, { ...input, constraints: c.constraints }, c.conversationId));
    } catch (error) { return errorResult(error); }
  });

  server.registerTool("view_cart", {
    title: "View cart",
    description: "Return the active cart belonging to the authenticated user and its effective policy constraints.",
    inputSchema: z.object({}), outputSchema: cartOutput
  }, async (_input, ctx) => {
    try { const c = await mcpRequestContext(ctx); return success(await viewCart(c.userId)); }
    catch (error) { return errorResult(error); }
  });

  server.registerTool("preview_order", {
    title: "Preview order",
    description: "Validate the cart, calculate totals and ETA, and issue a single-use confirmation id that expires in ten minutes. Never places an order. Pass every restriction the user has stated.",
    inputSchema: z.object({ constraints: constraintsSchema }), outputSchema: previewOutput
  }, async (input, ctx) => {
    try {
      const c = await contextForTool(ctx, input.constraints);
      return success(await previewOrder(c.userId, c.constraints, c.conversationId));
    } catch (error) { return errorResult(error); }
  });

  server.registerTool("place_order", {
    title: "Place order",
    description: "Create an order only with a valid, unexpired, unused confirmation id from preview_order. A second call with confirm_high_value=true may be required for acknowledgements.",
    inputSchema: z.object({ confirmation_id: z.uuid(), confirm_high_value: z.boolean().optional() }),
    outputSchema: placeOutput
  }, async (input, ctx) => {
    try { const c = await mcpRequestContext(ctx); return success(await placeOrder(c.userId, input.confirmation_id, input.confirm_high_value ?? false)); }
    catch (error) { return errorResult(error); }
  });

  server.registerTool("track_order", {
    title: "Track order",
    description: "Return current status and reached timeline for an order owned by the authenticated user.",
    inputSchema: z.object({ order_id: z.uuid() }), outputSchema: trackOutput
  }, async (input, ctx) => {
    try { const c = await mcpRequestContext(ctx); return success(await trackOrder(c.userId, input.order_id)); }
    catch (error) { return errorResult(error); }
  });

  server.registerTool("cancel_order", {
    title: "Cancel order",
    description: "Cancel an owned order before it reaches OUT_FOR_DELIVERY. Repeated cancellation is idempotent.",
    inputSchema: z.object({ order_id: z.uuid() }), outputSchema: cancelOutput
  }, async (input, ctx) => {
    try { const c = await mcpRequestContext(ctx); return success(await cancelOrder(c.userId, input.order_id)); }
    catch (error) { return errorResult(error); }
  });
}
