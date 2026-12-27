import { createHash } from "node:crypto";
import { and, eq, isNull, lt, gt, sql } from "drizzle-orm";
import { getDb } from "../db/client";
import {
  carts, cartItems, confirmations, conversations, dishes, orderItems, orders,
  restaurants, type CartSnapshotItem, type EffectiveConstraints
} from "../db/schema";
import { loadProfile } from "./user-context";
import { acknowledgementsForOrder, assertDishAllowed, DomainError, mergeConstraints } from "./policy";
import { restaurantIsOpenNow, normalizeAllergens, type VegType } from "../db/dataset-map";
import { calculateEta, haversineKm } from "./location";
import type { RequestConstraints } from "../chat/request-constraints";

const safeName = (value: string) => value.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 80);
const intEnv = (key: string, fallback: number) => {
  const value = Number(process.env[key] ?? fallback);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};

type CartDishRow = {
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  allergens: string[];
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  prepMinutes: number;
  currentPrice: number;
};

function makeCartHash(restaurantId: string, items: CartSnapshotItem[]): string {
  const canonical = [
    restaurantId,
    ...items.map((item) => `${item.dishId}:${item.quantity}:${item.unitPrice}`).sort()
  ].join("|");
  return createHash("sha256").update(canonical).digest("hex");
}

async function loadCartRows(tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0], cartId: string) {
  return tx.select({
    dishId: dishes.id, name: dishes.name, quantity: cartItems.quantity,
    unitPrice: cartItems.unitPrice, allergens: dishes.allergens, vegType: dishes.vegType,
    jainFriendly: dishes.jainFriendly, spiceLevel: dishes.spiceLevel,
    prepMinutes: dishes.prepMinutes, currentPrice: dishes.price
  }).from(cartItems).innerJoin(dishes, eq(dishes.id, cartItems.dishId))
    .where(eq(cartItems.cartId, cartId));
}

export async function previewOrder(
  userId: string,
  current?: EffectiveConstraints,
  conversationId: string | null = null,
  requestConstraints?: RequestConstraints
) {
  const profile = await loadProfile(userId);
  return getDb().transaction(async (tx) => {
    const [cart] = await tx.select().from(carts).where(and(
      eq(carts.userId, userId), eq(carts.status, "ACTIVE")
    )).limit(1);
    if (!cart) throw new DomainError("CART_EMPTY", "Your cart is empty.");
    await tx.execute(sql`SELECT id FROM carts WHERE id = ${cart.id} FOR UPDATE`);
    const [lockedCart] = await tx.select().from(carts).where(eq(carts.id, cart.id)).limit(1);
    if (!lockedCart?.restaurantId) throw new DomainError("CART_EMPTY", "Your cart is empty.");

    const [restaurant] = await tx.select().from(restaurants)
      .where(eq(restaurants.id, lockedCart.restaurantId)).limit(1);
    if (!restaurant) throw new DomainError("RESTAURANT_NOT_FOUND", "Restaurant does not exist.");
    if (restaurant.city !== profile.city) throw new DomainError("NOT_SERVICEABLE", "Restaurant is outside the profile city.", { city: profile.city, restaurantName: safeName(restaurant.name) });
    if (!restaurantIsOpenNow({ is_open: restaurant.isOpen, open_hours: restaurant.openHours })) {
      throw new DomainError("RESTAURANT_CLOSED", "This restaurant is not accepting orders right now.", { restaurantName: safeName(restaurant.name) });
    }

    const rows = await loadCartRows(tx, lockedCart.id);
    if (rows.length === 0) throw new DomainError("CART_EMPTY", "Your cart is empty.");
    const constraints = mergeConstraints(profile, lockedCart.constraints as EffectiveConstraints, current);
    const effectiveMaxTotal = requestConstraints?.max_total ?? constraints.max_total;
    const effectiveMaxEta = requestConstraints?.max_eta_minutes ?? constraints.max_eta_minutes;
    for (const item of rows) {
      assertDishAllowed({
        name: item.name,
        vegType: item.vegType as VegType,
        jainFriendly: item.jainFriendly,
        allergens: item.allergens,
        price: item.unitPrice
      }, constraints, requestConstraints);
      if (item.currentPrice !== item.unitPrice) {
        throw new DomainError("CART_PRICE_CHANGED", "A menu price changed. Review your cart before previewing again.");
      }
    }

    const snapshot: CartSnapshotItem[] = rows.map((item) => ({
      dishId: item.dishId, name: safeName(item.name), quantity: item.quantity,
      unitPrice: item.unitPrice, allergens: normalizeAllergens(item.allergens), vegType: item.vegType as VegType,
      jainFriendly: item.jainFriendly, spiceLevel: item.spiceLevel, prepMinutes: item.prepMinutes
    }));
    const subtotal = snapshot.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
    const deliveryFee = 0;
    const total = subtotal + deliveryFee;
    const acknowledgements = acknowledgementsForOrder(total, profile.defaultBudget, effectiveMaxTotal);
    const distance = haversineKm(profile.lat, profile.lng, restaurant.lat, restaurant.lng);
    const eta = calculateEta(Math.max(...snapshot.map((item) => item.prepMinutes)), distance);
    if (effectiveMaxEta !== undefined && eta > effectiveMaxEta) {
      throw new DomainError("ETA_EXCEEDED", "The estimated delivery time exceeds your requested maximum.");
    }
    await tx.update(carts).set({ constraints, updatedAt: new Date() }).where(eq(carts.id, lockedCart.id));
    const hash = makeCartHash(restaurant.id, snapshot);
    const now = new Date();
    await tx.update(confirmations).set({ expiresAt: now }).where(and(
      eq(confirmations.userId, userId), isNull(confirmations.usedAt), gt(confirmations.expiresAt, now)
    ));
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);
    const [confirmation] = await tx.insert(confirmations).values({
      userId, cartId: lockedCart.id, cartSnapshot: snapshot, cartHash: hash,
      restaurantId: restaurant.id, subtotal, deliveryFee, total,
      acknowledgementsRequired: acknowledgements,
      explicitMaxTotal: effectiveMaxTotal ?? null,
      explicitMaxEta: effectiveMaxEta ?? null,
      expiresAt
    }).returning({ id: confirmations.id, expiresAt: confirmations.expiresAt });

    const pendingConversationId = conversationId ?? lockedCart.conversationId
    if (pendingConversationId) {
      await tx.update(conversations).set({
        state: acknowledgements.length > 0 ? "AWAITING_HIGH_VALUE" : "AWAITING_CONFIRMATION",
        pendingConfirmationId: confirmation.id, pendingCartHash: hash,
        pendingRequiresHighValue: acknowledgements.length > 0,
        pendingAcknowledgements: acknowledgements,
        askedClarification: false,
        clarificationType: null,
        clarificationContext: null,
        updatedAt: new Date()
      }).where(eq(conversations.id, pendingConversationId));
    }

    return {
      confirmation_id: confirmation.id,
      expires_at: confirmation.expiresAt.toISOString(),
      restaurant: { id: restaurant.id, name: safeName(restaurant.name), cuisine: restaurant.cuisine },
      items: snapshot.map((item) => ({
        dish_id: item.dishId, name: item.name, quantity: item.quantity,
        unit_price: item.unitPrice, allergens: item.allergens, veg_type: item.vegType
      })),
      subtotal, delivery_fee: deliveryFee, total, eta_minutes: eta,
      effective_constraints: {
        diet: constraints.diet, exclude_allergens: constraints.exclude_allergens,
        ...(effectiveMaxTotal !== undefined ? { max_total: effectiveMaxTotal } : {}),
        ...(effectiveMaxEta !== undefined ? { max_eta_minutes: effectiveMaxEta } : {})
      },
      acknowledgements_required: acknowledgements,
      warnings: []
    };
  });
}

type PlaceOrderResult =
  | { ok: true; order: Record<string, unknown>; confirmation_used: true }
  | { ok: false; code: string; message: string };

export async function placeOrder(userId: string, confirmationId: string, confirmHighValue = false) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(confirmationId)) {
    throw new DomainError("CONFIRMATION_INVALID", "The confirmation ID is invalid.");
  }
  const result: PlaceOrderResult = await getDb().transaction(async (tx): Promise<PlaceOrderResult> => {
    const [confirmation] = await tx.select().from(confirmations)
      .where(and(eq(confirmations.id, confirmationId), eq(confirmations.userId, userId))).limit(1);
    if (!confirmation) return { ok: false, code: "NOT_FOUND", message: "Confirmation does not exist." };

    // Lock order: cart first, then confirmation, consistently across order operations.
    await tx.execute(sql`SELECT id FROM carts WHERE id = ${confirmation.cartId} FOR UPDATE`);
    await tx.execute(sql`SELECT id FROM confirmations WHERE id = ${confirmation.id} AND user_id = ${userId} FOR UPDATE`);
    const [lockedConfirmation] = await tx.select().from(confirmations)
      .where(and(eq(confirmations.id, confirmation.id), eq(confirmations.userId, userId))).limit(1);
    if (!lockedConfirmation) return { ok: false, code: "NOT_FOUND", message: "Confirmation does not exist." };
    if (lockedConfirmation.usedAt) return { ok: false, code: "CONFIRMATION_USED", message: "This confirmation has already been used." };
    if (lockedConfirmation.expiresAt <= new Date()) return { ok: false, code: "CONFIRMATION_EXPIRED", message: "This confirmation has expired. Preview the order again." };

    const [cart] = await tx.select().from(carts).where(and(
      eq(carts.id, lockedConfirmation.cartId), eq(carts.userId, userId),
      eq(carts.status, "ACTIVE")
    )).limit(1);
    if (!cart) return { ok: false, code: "CONFIRMATION_MISMATCH", message: "The cart is no longer active. Preview again." };

    const rows = await loadCartRows(tx, cart.id);
    const currentItems: CartSnapshotItem[] = rows.map((item) => ({
      dishId: item.dishId, name: safeName(item.name), quantity: item.quantity,
      unitPrice: item.unitPrice, allergens: normalizeAllergens(item.allergens), vegType: item.vegType as VegType,
      jainFriendly: item.jainFriendly, spiceLevel: item.spiceLevel, prepMinutes: item.prepMinutes
    }));
    if (makeCartHash(cart.restaurantId ?? "", currentItems) !== lockedConfirmation.cartHash) {
      return { ok: false, code: "CONFIRMATION_MISMATCH", message: "Your cart changed after preview. Preview the order again." };
    }
    if (rows.some((item) => item.currentPrice !== item.unitPrice)) {
      return { ok: false, code: "CONFIRMATION_MISMATCH", message: "A dish price changed after preview. Preview again." };
    }

    const profile = await loadProfile(userId);
    const [restaurant] = await tx.select().from(restaurants)
      .where(eq(restaurants.id, lockedConfirmation.restaurantId)).limit(1);
    if (!restaurant || restaurant.city !== profile.city) {
      return { ok: false, code: "NOT_SERVICEABLE", message: "This restaurant is no longer serviceable." };
    }
    if (!restaurantIsOpenNow({ is_open: restaurant.isOpen, open_hours: restaurant.openHours })) {
      return { ok: false, code: "RESTAURANT_CLOSED", message: "This restaurant is no longer accepting orders." };
    }

    const constraints: EffectiveConstraints = {
      diet: profile.diet,
      exclude_allergens: profile.allergens,
      ...(lockedConfirmation.explicitMaxTotal !== null
        ? { max_total: lockedConfirmation.explicitMaxTotal } : {}),
      ...(lockedConfirmation.explicitMaxEta !== null
        ? { max_eta_minutes: lockedConfirmation.explicitMaxEta } : {})
    };
    const merged = mergeConstraints(profile, cart.constraints as EffectiveConstraints, constraints);
    try {
      for (const item of rows) {
        assertDishAllowed({
          vegType: item.vegType as VegType, jainFriendly: item.jainFriendly,
          allergens: item.allergens
        }, merged);
      }
      const acknowledgements = acknowledgementsForOrder(
        lockedConfirmation.total, profile.defaultBudget, merged.max_total
      );
      const currentEta = calculateEta(
        Math.max(...rows.map((item) => item.prepMinutes)),
        haversineKm(profile.lat, profile.lng, restaurant.lat, restaurant.lng)
      );
      if (merged.max_eta_minutes !== undefined && currentEta > merged.max_eta_minutes) {
        return { ok: false, code: "ETA_EXCEEDED", message: "The delivery estimate no longer meets your requested maximum." };
      }
      if (acknowledgements.length > 0) {
        if (!lockedConfirmation.reconfirmPromptedAt) {
          await tx.update(confirmations).set({ reconfirmPromptedAt: new Date() })
            .where(and(eq(confirmations.id, lockedConfirmation.id), isNull(confirmations.usedAt)));
          return {
            ok: false, code: "BUDGET_RECONFIRM_REQUIRED",
            message: "This order needs your acknowledgement. Confirm once more to proceed."
          };
        }
        if (!confirmHighValue) {
          return {
            ok: false, code: "BUDGET_RECONFIRM_REQUIRED",
            message: "Explicit acknowledgement is required before placing this order."
          };
        }
      }
    } catch (error) {
      if (error instanceof DomainError) return { ok: false, code: error.code, message: error.message };
      throw error;
    }

    const now = new Date();
    const [consumed] = await tx.update(confirmations).set({ usedAt: now })
      .where(and(eq(confirmations.id, lockedConfirmation.id), isNull(confirmations.usedAt)))
      .returning({ id: confirmations.id });
    if (!consumed) return { ok: false, code: "CONFIRMATION_USED", message: "This confirmation has already been used." };

    const [order] = await tx.insert(orders).values({
      userId, restaurantId: lockedConfirmation.restaurantId,
      confirmationId: lockedConfirmation.id, total: lockedConfirmation.total, placedAt: now
    }).returning();
    await tx.insert(orderItems).values(currentItems.map((item) => ({
      orderId: order.id, dishId: item.dishId, name: item.name,
      quantity: item.quantity, unitPrice: item.unitPrice,
      allergens: item.allergens, vegType: item.vegType, jainFriendly: item.jainFriendly
    })));
    await tx.update(carts).set({ status: "CONVERTED", updatedAt: now }).where(eq(carts.id, cart.id));
    return {
      ok: true,
      confirmation_used: true,
      order: {
        id: order.id, status: "PLACED", total: order.total,
        restaurant: { id: restaurant.id, name: safeName(restaurant.name) },
        items: currentItems.map((item) => ({
          dish_id: item.dishId, name: item.name, quantity: item.quantity, unit_price: item.unitPrice
        })),
        placed_at: now.toISOString()
      }
    };
  });

  if (!result.ok) throw new DomainError(result.code, result.message);
  const [order] = await getDb().select().from(orders).where(and(
    eq(orders.id, String(result.order.id)), eq(orders.userId, userId)
  )).limit(1);
  const eta = order ? await getOrderEta(userId, order.id) : null;
  return {
    ...result,
    order: { ...result.order, eta_minutes: eta }
  };
}

async function getOrderEta(userId: string, orderId: string): Promise<number | null> {
  const profile = await loadProfile(userId);
  const rows = await getDb().select({
    lat: restaurants.lat, lng: restaurants.lng, prepMinutes: dishes.prepMinutes
  }).from(orders).innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .innerJoin(dishes, eq(dishes.id, orderItems.dishId))
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)));
  if (!rows.length) return null;
  const prepMinutes = Math.max(...rows.map(row => row.prepMinutes));
  const restaurant = rows[0];
  return calculateEta(prepMinutes, haversineKm(profile.lat, profile.lng, restaurant.lat, restaurant.lng));
}

function lifecycle(placedAt: Date, cancelledAt: Date | null, now = new Date()) {
  if (cancelledAt) return { status: "CANCELLED", timeline: [{ status: "PLACED", at: placedAt.toISOString() }, { status: "CANCELLED", at: cancelledAt.toISOString() }] };
  const accepted = intEnv("ORDER_ACCEPTED_SECONDS", 30);
  const preparing = intEnv("ORDER_PREPARING_SECONDS", 60);
  const out = intEnv("ORDER_OUT_FOR_DELIVERY_SECONDS", 180);
  const delivered = intEnv("ORDER_DELIVERED_SECONDS", 300);
  const elapsed = Math.max(0, (now.getTime() - placedAt.getTime()) / 1000);
  const stages = [
    { status: "PLACED", seconds: 0 },
    { status: "ACCEPTED", seconds: accepted },
    { status: "PREPARING", seconds: preparing },
    { status: "OUT_FOR_DELIVERY", seconds: out },
    { status: "DELIVERED", seconds: delivered }
  ];
  const reached = stages.filter((stage) => elapsed >= stage.seconds);
  const latest = reached[reached.length - 1] ?? stages[0];
  return {
    status: latest.status,
    timeline: reached.map((stage) => ({
      status: stage.status,
      at: new Date(placedAt.getTime() + stage.seconds * 1000).toISOString()
    }))
  };
}

export async function trackOrder(userId: string, orderId: string) {
  const [order] = await getDb().select().from(orders).where(and(
    eq(orders.id, orderId), eq(orders.userId, userId)
  )).limit(1);
  if (!order) throw new DomainError("NOT_FOUND", "Order not found.");
  const state = lifecycle(order.placedAt, order.cancelledAt);
  const [restaurant] = await getDb().select().from(restaurants)
    .where(eq(restaurants.id, order.restaurantId)).limit(1);
  const eta = await getOrderEta(userId, orderId);
  const items = await getDb().select({
    name: orderItems.name,
    quantity: orderItems.quantity,
    unit_price: orderItems.unitPrice
  }).from(orderItems).where(eq(orderItems.orderId, orderId));
  return {
    order_id: order.id,
    status: state.status,
    placed_at: order.placedAt.toISOString(),
    total: order.total,
    items,
    eta_minutes: eta,
    can_cancel: !order.cancelledAt && state.status !== "OUT_FOR_DELIVERY" && state.status !== "DELIVERED",
    timeline: state.timeline,
    restaurant: restaurant ? { id: restaurant.id, name: safeName(restaurant.name) } : null
  };
}

export async function cancelOrder(userId: string, orderId: string) {
  const now = new Date();
  const outSeconds = intEnv("ORDER_OUT_FOR_DELIVERY_SECONDS", 180);
  const latestCancelablePlacedAt = new Date(now.getTime() - outSeconds * 1000);
  const [updated] = await getDb().update(orders).set({ cancelledAt: now })
    .where(and(
      eq(orders.id, orderId), eq(orders.userId, userId),
      isNull(orders.cancelledAt), gt(orders.placedAt, latestCancelablePlacedAt)
    )).returning({ id: orders.id, cancelledAt: orders.cancelledAt });
  if (updated) return {
    order_id: updated.id, status: "CANCELLED", cancelled_at: updated.cancelledAt?.toISOString()
  };

  const [order] = await getDb().select().from(orders).where(and(
    eq(orders.id, orderId), eq(orders.userId, userId)
  )).limit(1);
  if (!order) throw new DomainError("NOT_FOUND", "Order not found.");
  if (order.cancelledAt) return {
    order_id: order.id, status: "CANCELLED", cancelled_at: order.cancelledAt.toISOString()
  };
  throw new DomainError("ORDER_NOT_CANCELLABLE", "Orders cannot be cancelled after they are out for delivery.");
}
