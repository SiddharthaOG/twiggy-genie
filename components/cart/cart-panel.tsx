"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Button } from "../ui/button";
import { ConstraintChip } from "../ui/constraint-chip";

export type CartItem = {
  dish_id: string; name: string; quantity: number; unit_price: number;
  allergens: string[]; veg_type: string; veg: boolean; jain_friendly: boolean;
};
export type CartView = {
  cart: {
    id: string | null; restaurant_id: string | null;
    restaurant: { id: string; name: string; cuisine: string } | null;
    items: CartItem[]; subtotal: number; delivery_fee: number; total: number;
  };
  effective_constraints: { diet?: string; exclude_allergens?: string[] } | null;
  is_orderable: boolean;
};

function isCartView(value: unknown): value is CartView {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<CartView>;
  return Boolean(candidate.cart && Array.isArray(candidate.cart.items));
}

export function CartPanel({ onPreview }: { onPreview: () => void }) {
  const [data, setData] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const reduceMotion = useReducedMotion();

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/cart", { cache: "no-store", credentials: "same-origin" });
      const body: unknown = await response.json();
      if (!response.ok) {
        const detail = body && typeof body === "object" && "error" in body
          ? (body as { error?: { message?: string; code?: string } }).error : undefined;
        throw new Error(detail?.message ?? detail?.code ?? `Cart request failed (${response.status}).`);
      }
      if (!isCartView(body)) throw new Error("Cart response had an unexpected shape.");
      setData(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load your basket.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => void refresh());
    const onFocus = () => void refresh();
    const onCartUpdated = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (isCartView(detail)) setData(detail);
      void refresh();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("twiggy:cart-updated", onCartUpdated);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("twiggy:cart-updated", onCartUpdated);
    };
  }, [refresh]);

  const updateQuantity = async (item: CartItem, quantity: number) => {
    try {
      const response = await fetch("/api/cart", {
        method: "PATCH", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dish_id: item.dish_id, quantity, mode: quantity < 1 ? "remove" : "set" })
      });
      if (!response.ok) throw new Error(`Cart update failed (${response.status}).`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update your basket.");
    }
  };

  const cart = data?.cart;
  return (
    <aside className="card flex h-full min-h-[410px] flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-[var(--tw-line)] px-5 py-4">
        <div>
          <p className="eyebrow text-[var(--tw-muted)]">Your order</p>
          <h2 className="display-font mt-1 text-[26px]">The basket</h2>
        </div>
        <span className="rounded-full bg-[var(--tw-saffron)]/20 px-3 py-1 text-xs font-bold">{cart?.items.length ?? 0} items</span>
      </div>
      <div className="flex-1 space-y-3 p-5">
        {loading ? <p role="status" className="text-sm text-[var(--tw-muted)]">Loading your basket…</p> :
          error ? <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700"><p>{error}</p><button className="mt-2 underline" onClick={() => void refresh()}>Retry</button></div> :
          !cart?.items.length ? (
            <div className="grid h-48 place-items-center rounded-2xl border border-dashed border-[var(--tw-line)] p-5 text-center">
              <div><div className="text-3xl">🥣</div><p className="mt-2 text-sm font-semibold">Your basket is waiting</p><p className="mt-1 text-xs text-[var(--tw-muted)]">Tell Genie what sounds good.</p></div>
            </div>
          ) : (
            <>
              {cart.restaurant && <div className="text-xs font-semibold text-[var(--tw-muted)]">{cart.restaurant.name} · {cart.restaurant.cuisine}</div>}
              <AnimatePresence initial={false}>
                {cart.items.map((item) => (
                  <motion.div key={item.dish_id}
                    initial={reduceMotion ? false : { opacity: 0, height: 0, scale: .98 }}
                    animate={{ opacity: 1, height: "auto", scale: 1 }}
                    exit={reduceMotion ? undefined : { opacity: 0, height: 0, scale: .97 }}
                    className="flex items-center justify-between gap-3 overflow-hidden rounded-2xl bg-[var(--tw-cream)] p-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{item.name}</p>
                      <p className="mt-1 text-xs text-[var(--tw-muted)]">₹{item.unit_price} each</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button aria-label={`Decrease ${item.name}`} onClick={() => void updateQuantity(item, item.quantity - 1)} className="grid h-7 w-7 place-items-center rounded-full bg-white text-sm">−</button>
                      <span className="w-4 text-center text-xs font-bold tabular-nums">{item.quantity}</span>
                      <button aria-label={`Increase ${item.name}`} onClick={() => void updateQuantity(item, item.quantity + 1)} className="grid h-7 w-7 place-items-center rounded-full bg-white text-sm">+</button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </>
          )}
        {data?.effective_constraints && (
          <div className="flex flex-wrap gap-2 pt-2">
            <ConstraintChip tone="green">{data.effective_constraints.diet ?? "Profile diet"}</ConstraintChip>
            {(data.effective_constraints.exclude_allergens ?? []).map((a) => <ConstraintChip key={a} tone="amber">No {a}</ConstraintChip>)}
          </div>
        )}
      </div>
      <div className="border-t border-[var(--tw-line)] bg-white/65 p-5">
        <div className="mb-3 flex items-center justify-between text-sm"><span className="text-[var(--tw-muted)]">Subtotal</span><strong className="tabular-nums">₹{cart?.subtotal ?? 0}</strong></div>
        <div className="mb-4 flex items-center justify-between"><span className="text-sm text-[var(--tw-muted)]">Total</span><strong className="display-font text-[28px] tabular-nums">₹{cart?.total ?? 0}</strong></div>
        <Button className="w-full" tone="dark" disabled={loading || Boolean(error) || !cart?.items.length || !data?.is_orderable} onClick={onPreview}>Preview order <span aria-hidden>→</span></Button>
      </div>
    </aside>
  );
}
