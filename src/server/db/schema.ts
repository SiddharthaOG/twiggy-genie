import {
  boolean, check, doublePrecision, index, integer, jsonb, pgEnum, pgTable,
  text, timestamp, unique, uniqueIndex, uuid
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export type LanguagePreference = "en" | "hinglish" | "hi" | "auto";
export type ClarificationType = "budget" | "eta" | "cuisine_dish" | "dietary_preference" | "other";
export type ClarificationContext = {
  type: ClarificationType;
  prompt?: string;
  askedAt?: string;
  requestConstraints?: {
    max_total?: number;
    max_eta_minutes?: number;
    max_dish_price?: number;
    jain_only?: boolean;
    spice_preference?: "spicy" | "mild";
    open_now?: boolean;
  };
};

export type EffectiveConstraints = {
  diet?: "veg" | "jain" | "eggetarian" | "nonveg";
  exclude_allergens?: string[];
  max_total?: number;
  max_eta_minutes?: number;
};

export type CartSnapshotItem = {
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  allergens: string[];
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly: boolean;
  spiceLevel: number;
  prepMinutes: number;
};

export const dietEnum = pgEnum("diet", ["veg", "jain", "eggetarian", "nonveg"]);
export const conversationStateEnum = pgEnum("conversation_state", [
  "IDLE", "AWAITING_CONFIRMATION", "AWAITING_HIGH_VALUE"
]);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").unique(),
  passwordHash: text("password_hash"),
  name: text("name"),
  isEvalUser: boolean("is_eval_user").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const profiles = pgTable("profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  address: text("address"),
  city: text("city").notNull(),
  diet: dietEnum("diet").notNull(),
  allergens: text("allergens").array().notNull().default([]),
  defaultBudget: integer("default_budget").notNull().default(500),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  language: text("language", { enum: ["en", "hinglish", "hi", "auto"] }).notNull().default("en"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const sessions = pgTable("sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const apiTokens = pgTable("api_tokens", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  label: text("label"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const restaurants = pgTable("restaurants", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  cuisine: text("cuisine").notNull(),
  description: text("description"),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  rating: doublePrecision("rating").notNull(),
  openHours: text("open_hours").notNull(),
  isOpen: boolean("is_open").notNull(),
  priceBand: integer("price_band").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
}, (t) => [
  index("restaurants_city_idx").on(t.city),
  index("restaurants_city_open_idx").on(t.city, t.isOpen)
]);

export const dishes = pgTable("dishes", {
  id: text("id").primaryKey(),
  restaurantId: text("restaurant_id").notNull().references(() => restaurants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  vegType: text("veg_type").notNull(),
  jainFriendly: boolean("jain_friendly").notNull(),
  spiceLevel: integer("spice_level").notNull(),
  allergens: text("allergens").array().notNull(),
  price: integer("price").notNull(),
  prepMinutes: integer("prep_minutes").notNull(),
  rating: doublePrecision("rating").notNull()
}, (t) => [
  index("dishes_restaurant_idx").on(t.restaurantId),
  index("dishes_restaurant_price_idx").on(t.restaurantId, t.price)
]);

export const conversations = pgTable("conversations", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title"),
  state: conversationStateEnum("state").notNull().default("IDLE"),
  askedClarification: boolean("asked_clarification").notNull().default(false),
  clarificationType: text("clarification_type", {
    enum: ["budget", "eta", "cuisine_dish", "dietary_preference", "other"]
  }).$type<ClarificationType | null>(),
  clarificationContext: jsonb("clarification_context").$type<ClarificationContext | null>(),
  constraints: jsonb("constraints").$type<EffectiveConstraints>().notNull().default({}),
  pendingConfirmationId: uuid("pending_confirmation_id"),
  pendingCartHash: text("pending_cart_hash"),
  pendingRequiresHighValue: boolean("pending_requires_high_value").notNull().default(false),
  pendingAcknowledgements: jsonb("pending_acknowledgements").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
}, (t) => [index("conversations_user_updated_idx").on(t.userId, t.updatedAt)]);

export const carts = pgTable("carts", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
  restaurantId: text("restaurant_id").references(() => restaurants.id),
  status: text("status").notNull().default("ACTIVE"),
  constraints: jsonb("constraints").$type<EffectiveConstraints>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
}, (t) => [
  uniqueIndex("carts_one_active_per_user").on(t.userId).where(sql`${t.status} = 'ACTIVE'`),
  index("carts_user_status_idx").on(t.userId, t.status)
]);

export const cartItems = pgTable("cart_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  cartId: uuid("cart_id").notNull().references(() => carts.id, { onDelete: "cascade" }),
  dishId: text("dish_id").notNull().references(() => dishes.id),
  quantity: integer("quantity").notNull(),
  unitPrice: integer("unit_price").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
}, (t) => [
  unique("cart_items_cart_dish_unique").on(t.cartId, t.dishId),
  check("cart_items_quantity_check", sql`${t.quantity} > 0 AND ${t.quantity} <= 20`)
]);

export const confirmations = pgTable("confirmations", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  cartId: uuid("cart_id").notNull().references(() => carts.id),
  cartSnapshot: jsonb("cart_snapshot").$type<CartSnapshotItem[]>().notNull(),
  cartHash: text("cart_hash").notNull(),
  restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
  subtotal: integer("subtotal").notNull(),
  deliveryFee: integer("delivery_fee").notNull().default(0),
  total: integer("total").notNull(),
  acknowledgementsRequired: jsonb("acknowledgements_required").$type<string[]>().notNull().default([]),
  explicitMaxTotal: integer("explicit_max_total"),
  // Order-specific ETA ceiling is snapshot-bound so later cart changes cannot loosen it.
  explicitMaxEta: integer("explicit_max_eta"),
  reconfirmPromptedAt: timestamp("reconfirm_prompted_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
}, (t) => [
  index("confirmations_user_id_idx").on(t.userId, t.id),
  index("confirmations_cart_idx").on(t.cartId)
]);

export const orders = pgTable("orders", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
  confirmationId: uuid("confirmation_id").notNull().unique().references(() => confirmations.id),
  total: integer("total").notNull(),
  placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true })
}, (t) => [index("orders_user_placed_idx").on(t.userId, t.placedAt)]);

export const orderItems = pgTable("order_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  dishId: text("dish_id").notNull(),
  name: text("name").notNull(),
  quantity: integer("quantity").notNull(),
  unitPrice: integer("unit_price").notNull(),
  allergens: text("allergens").array().notNull().default([]),
  vegType: text("veg_type").notNull(),
  jainFriendly: boolean("jain_friendly").notNull()
});

export const messages = pgTable("messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: jsonb("content").$type<{ text?: string; parts?: unknown[] }>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
}, (t) => [index("messages_conversation_created_idx").on(t.conversationId, t.createdAt)]);


export const chatRateLimits = pgTable("chat_rate_limits", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  requestCount: integer("request_count").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});
