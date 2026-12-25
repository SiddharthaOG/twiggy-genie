"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Button } from "../ui/button";
import { ConstraintChip } from "../ui/constraint-chip";
import { useModalDrawer } from "../ui/use-modal-drawer";
import { createCartResponseTracker, createSerialQueue } from "./cart-sync";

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

export function formatItemCount(count: number): string {
  return `${count} ${count === 1 ? "item" : "items"}`;
}

export function CartPanel({ onPreview }: { onPreview: () => void }) {
  const [data, setData] = useState<CartView | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);

  const mountedRef = useRef(true);
  const hasLoadedRef = useRef(false);
  const requestTrackerRef = useRef(createCartResponseTracker());
  const patchQueueRef = useRef(createSerialQueue());
  const pendingQtyRef = useRef<Map<string, number>>(new Map());
  const inFlightGetRef = useRef<Promise<void> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const panelRef = useRef<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const reduceMotion = useReducedMotion();

  useModalDrawer({
    open: mobileOpen,
    onClose: () => setMobileOpen(false),
    containerRef: panelRef,
    triggerRef,
    initialFocusRef: closeRef
  });

  const refresh = useCallback(async (options?: { force?: boolean }) => {
    if (!options?.force && inFlightGetRef.current) {
      return inFlightGetRef.current;
    }

    const requestId = requestTrackerRef.current.startRequest();
    const controller = new AbortController();
    abortControllerRef.current?.abort();
    abortControllerRef.current = controller;

    if (!hasLoadedRef.current) setInitialLoading(true);
    else setIsRefreshing(true);
    setError("");

    let task!: Promise<void>;
    task = (async () => {
      try {
        const response = await fetch("/api/cart", {
          cache: "no-store",
          credentials: "same-origin",
          signal: controller.signal
        });
        const body: unknown = await response.json();
        if (!mountedRef.current || controller.signal.aborted) return;
        if (!requestTrackerRef.current.shouldApply(requestId)) return;

        if (!response.ok) {
          const detail = body && typeof body === "object" && "error" in body
            ? (body as { error?: { message?: string; code?: string } }).error : undefined;
          throw new Error(detail?.message ?? detail?.code ?? `Cart request failed (${response.status}).`);
        }
        if (!isCartView(body)) throw new Error("Cart response had an unexpected shape.");
        hasLoadedRef.current = true;
        setData(body);
      } catch (cause) {
        if (!mountedRef.current || controller.signal.aborted) return;
        if (cause instanceof Error && cause.name === "AbortError") return;
        setError(cause instanceof Error ? cause.message : "Could not load your basket.");
      } finally {
        if (inFlightGetRef.current === task) {
          inFlightGetRef.current = null;
        }
        if (mountedRef.current && !controller.signal.aborted) {
          setInitialLoading(false);
          setIsRefreshing(false);
        }
      }
    })();

    inFlightGetRef.current = task;
    return task;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    queueMicrotask(() => void refresh());
    const onFocus = () => void refresh();
    const onCartUpdated = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (isCartView(detail)) {
        const requestId = requestTrackerRef.current.startRequest();
        if (requestTrackerRef.current.shouldApply(requestId) && mountedRef.current) {
          hasLoadedRef.current = true;
          setData(detail);
        }
      }
      void refresh({ force: true });
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("twiggy:cart-updated", onCartUpdated);
    return () => {
      mountedRef.current = false;
      abortControllerRef.current?.abort();
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("twiggy:cart-updated", onCartUpdated);
    };
  }, [refresh]);

  const adjustQuantity = (item: CartItem, delta: number) => {
    const baseQty = pendingQtyRef.current.get(item.dish_id) ?? item.quantity;
    const nextQty = Math.max(0, baseQty + delta);
    pendingQtyRef.current.set(item.dish_id, nextQty);
    setError("");

    void patchQueueRef.current.enqueue(async () => {
      const targetQty = nextQty;
      try {
        const requestId = requestTrackerRef.current.startRequest();
        const response = await fetch("/api/cart", {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            dish_id: item.dish_id,
            quantity: targetQty,
            mode: targetQty < 1 ? "remove" : "set"
          })
        });
        if (!mountedRef.current) return;
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          const detail = body && typeof body === "object" && "error" in body
            ? (body as { error?: { message?: string; code?: string } }).error : undefined;
          throw new Error(detail?.message ?? detail?.code ?? `Cart update failed (${response.status}).`);
        }
        if (isCartView(body) && requestTrackerRef.current.shouldApply(requestId)) {
          hasLoadedRef.current = true;
          setData(body);
        } else {
          await refresh({ force: true });
        }
      } catch (cause) {
        if (!mountedRef.current) return;
        pendingQtyRef.current.delete(item.dish_id);
        setError(cause instanceof Error ? cause.message : "Could not update your basket.");
        await refresh({ force: true });
      } finally {
        if (pendingQtyRef.current.get(item.dish_id) === targetQty) {
          pendingQtyRef.current.delete(item.dish_id);
        }
      }
    });
  };

  const cart = data?.cart;
  const itemCount = cart?.items.reduce((count, item) => count + item.quantity, 0) ?? 0;
  const countLabel = formatItemCount(itemCount);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={mobileOpen}
        aria-controls="tw-basket-panel"
        className="tw-mobile-cart-trigger xl:hidden"
        onClick={() => setMobileOpen(true)}
      >
        <span className="text-left">
          <strong className="block text-sm">Your basket · {countLabel}</strong>
          <span className="text-[11px] text-white/65">₹{cart?.total ?? 0} total · Review order</span>
        </span>
        <span className="rounded-full bg-[var(--tw-saffron)] px-3 py-2 text-xs font-extrabold text-[var(--tw-espresso)]">Open ↑</span>
      </button>

      {mobileOpen && (
        <button
          type="button"
          tabIndex={-1}
          data-modal-backdrop="true"
          className="tw-mobile-cart-overlay xl:hidden"
          aria-label="Close basket"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        ref={panelRef}
        id="tw-basket-panel"
        role={mobileOpen ? "dialog" : undefined}
        aria-modal={mobileOpen ? "true" : undefined}
        aria-label="Your basket"
        className={`card flex h-full min-h-[410px] flex-col overflow-hidden ${mobileOpen ? "tw-mobile-cart-sheet" : "hidden xl:flex"}`}
      >
        <div className="flex items-center justify-between border-b border-[var(--tw-line)] px-5 py-4">
          <div>
            <p className="eyebrow text-[var(--tw-muted)]">Your order</p>
            <h2 className="display-font mt-1 text-[26px]">The basket</h2>
          </div>
          <div className="flex items-center gap-2">
            {isRefreshing && (
              <span role="status" aria-live="polite" className="text-[10px] font-semibold text-[var(--tw-muted)]">
                Updating…
              </span>
            )}
            <span className="rounded-full bg-[var(--tw-saffron)]/20 px-3 py-1 text-xs font-bold">{countLabel}</span>
            <button
              ref={closeRef}
              type="button"
              onClick={() => setMobileOpen(false)}
              className="grid h-11 w-11 place-items-center rounded-full bg-[var(--tw-cream-2)] text-lg text-[var(--tw-espresso)] transition-colors hover:bg-[var(--tw-cream)] xl:hidden"
              aria-label="Close basket"
            >
              ×
            </button>
          </div>
        </div>

        <div className={"cart-scroll-area flex-1 space-y-3 p-5 transition-opacity " + (isRefreshing ? "opacity-80" : "opacity-100")}>
          {initialLoading ? (
            <p role="status" className="text-sm text-[var(--tw-muted)]">Loading your basket…</p>
          ) : error && !cart?.items.length ? (
            <div role="alert" className="rounded-xl bg-[var(--tw-tomato)]/10 p-3 text-sm text-[var(--tw-tomato)]">
              <p>{error}</p>
              <button type="button" className="mt-2 font-semibold underline" onClick={() => void refresh({ force: true })}>Retry</button>
            </div>
          ) : !cart?.items.length ? (
            <div className="grid h-48 place-items-center rounded-2xl border border-dashed border-[var(--tw-line)] p-5 text-center">
              <div>
                <div className="text-3xl" aria-hidden="true">🥣</div>
                <p className="mt-2 text-sm font-semibold">Your basket is waiting</p>
                <p className="mt-1 text-xs text-[var(--tw-muted)]">Tell Genie what sounds good.</p>
              </div>
            </div>
          ) : (
            <>
              {error && (
                <div role="alert" className="flex items-center justify-between gap-2 rounded-xl bg-[var(--tw-tomato)]/10 p-2.5 text-xs text-[var(--tw-tomato)]">
                  <span>{error}</span>
                  <button type="button" className="shrink-0 font-semibold underline" onClick={() => void refresh({ force: true })}>Retry</button>
                </div>
              )}
              {cart.restaurant && <div className="text-xs font-semibold text-[var(--tw-muted)]">{cart.restaurant.name} · {cart.restaurant.cuisine}</div>}
              <AnimatePresence initial={false}>
                {cart.items.map((item) => (
                  <motion.div
                    key={item.dish_id}
                    initial={reduceMotion ? false : { opacity: 0, height: 0, scale: 0.98 }}
                    animate={{ opacity: 1, height: "auto", scale: 1 }}
                    exit={reduceMotion ? undefined : { opacity: 0, height: 0, scale: 0.97 }}
                    className="flex items-center justify-between gap-3 overflow-hidden rounded-2xl bg-[var(--tw-cream)] p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{item.name}</p>
                      <p className="mt-1 text-xs text-[var(--tw-muted)]">₹{item.unit_price} each</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button type="button" aria-label={`Decrease ${item.name}`} onClick={() => adjustQuantity(item, -1)} className="tw-stepper-button grid h-11 w-11 place-items-center rounded-full bg-white text-sm">−</button>
                      <span className="w-4 text-center text-xs font-bold tabular-nums">{item.quantity}</span>
                      <button type="button" aria-label={`Increase ${item.name}`} onClick={() => adjustQuantity(item, 1)} className="tw-stepper-button grid h-11 w-11 place-items-center rounded-full bg-white text-sm">+</button>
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
          <Button className="w-full" tone="accent" disabled={initialLoading || Boolean(error && !cart?.items.length) || !cart?.items.length || !data?.is_orderable} onClick={() => { onPreview(); setMobileOpen(false); }}>
            Preview order <span aria-hidden="true">→</span>
          </Button>
        </div>
      </aside>
    </>
  );
}
