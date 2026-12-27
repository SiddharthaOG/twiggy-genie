"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "../ui/button";
import { ConstraintChip } from "../ui/constraint-chip";
import { useModalDrawer } from "../ui/use-modal-drawer";
import { usePrefersReducedMotion } from "../ui/use-prefers-reduced-motion";
import {
  buildCartPatchPayload,
  createCartResponseTracker,
  createSerialQueue,
  EMPTY_CART_ERROR,
  nextCartErrorOnReadStart,
  nextCartErrorOnReadSuccess,
  type CartErrorState
} from "./cart-sync";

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

export function CartPanel({
  onPreview,
  refreshSignal = 0,
  previewing = false
}: {
  onPreview: () => void | Promise<void>;
  refreshSignal?: number;
  previewing?: boolean;
}) {
  const [data, setData] = useState<CartView | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorState, setErrorState] = useState<CartErrorState>(EMPTY_CART_ERROR);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [failedPatch, setFailedPatch] = useState<{ dish_id: string; targetQty: number } | null>(null);

  const mountedRef = useRef(true);
  const hasLoadedRef = useRef(false);
  const requestTrackerRef = useRef(createCartResponseTracker());
  const patchQueueRef = useRef(createSerialQueue());
  const pendingQtyRef = useRef<Map<string, number>>(new Map());
  const inFlightGetRef = useRef<Promise<void> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastRefreshSignalRef = useRef(refreshSignal);

  const panelRef = useRef<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const reduceMotion = usePrefersReducedMotion();

  useModalDrawer({
    open: mobileOpen,
    onClose: () => setMobileOpen(false),
    containerRef: panelRef,
    triggerRef,
    initialFocusRef: closeRef
  });

  const refresh = useCallback(async (options?: { force?: boolean; preserveError?: boolean }) => {
    if (!options?.force && inFlightGetRef.current) {
      return inFlightGetRef.current;
    }

    const requestId = requestTrackerRef.current.startRead();
    const controller = new AbortController();
    abortControllerRef.current?.abort();
    abortControllerRef.current = controller;

    if (!hasLoadedRef.current) setInitialLoading(true);
    else setIsRefreshing(true);
    if (!options?.preserveError) {
      setErrorState((prev) => nextCartErrorOnReadStart(prev));
    }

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
        if (!requestTrackerRef.current.shouldApplyRead(requestId)) return;

        if (!response.ok) {
          const detail = body && typeof body === "object" && "error" in body
            ? (body as { error?: { message?: string; code?: string } }).error : undefined;
          throw new Error(detail?.message ?? detail?.code ?? `Cart request failed (${response.status}).`);
        }
        if (!isCartView(body)) throw new Error("Cart response had an unexpected shape.");
        hasLoadedRef.current = true;
        setData(body);
        if (!options?.preserveError) {
          setErrorState((prev) => nextCartErrorOnReadSuccess(prev));
        }
      } catch (cause) {
        if (!mountedRef.current || controller.signal.aborted) return;
        if (cause instanceof Error && cause.name === "AbortError") return;
        setErrorState((prev) =>
          prev.source === "mutation" && prev.message
            ? prev
            : { message: cause instanceof Error ? cause.message : "Could not load your basket.", source: "read" }
        );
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
    const onFocus = () => void refresh({ preserveError: true });
    const onCartUpdated = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (isCartView(detail)) {
        const requestId = requestTrackerRef.current.startMutation();
        if (requestTrackerRef.current.shouldApplyMutation(requestId) && mountedRef.current) {
          hasLoadedRef.current = true;
          setData(detail);
        }
      }
      void refresh({ force: true, preserveError: true });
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

  useEffect(() => {
    if (refreshSignal === lastRefreshSignalRef.current) return;
    lastRefreshSignalRef.current = refreshSignal;
    void refresh({ force: true, preserveError: true });
  }, [refreshSignal, refresh]);

  const sendQuantityPatch = useCallback((dishId: string, targetQty: number) => {
    pendingQtyRef.current.set(dishId, targetQty);
    setErrorState(EMPTY_CART_ERROR);
    setFailedPatch(null);

    void patchQueueRef.current.enqueue(async () => {
      const requestId = requestTrackerRef.current.startMutation();
      // Cancel any older GET so it cannot race the mutation
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      inFlightGetRef.current = null;

      try {
        const response = await fetch("/api/cart", {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildCartPatchPayload(dishId, targetQty))
        });
        if (!mountedRef.current) return;
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          const detail = body && typeof body === "object" && "error" in body
            ? (body as { error?: { message?: string; code?: string } }).error : undefined;
          throw new Error(detail?.message ?? detail?.code ?? `Cart update failed (${response.status}).`);
        }
        if (isCartView(body) && requestTrackerRef.current.shouldApplyMutation(requestId)) {
          hasLoadedRef.current = true;
          setData(body);
          setErrorState(EMPTY_CART_ERROR);
          setFailedPatch(null);
        } else {
          await refresh({ force: true });
        }
      } catch (cause) {
        if (!mountedRef.current) return;
        pendingQtyRef.current.delete(dishId);
        const message = cause instanceof Error ? cause.message : "Could not update your basket.";
        setErrorState({ message, source: "mutation" });
        setFailedPatch({ dish_id: dishId, targetQty });
        // Reconcile basket silently without erasing the visible mutation failure.
        await refresh({ force: true, preserveError: true });
      } finally {
        if (pendingQtyRef.current.get(dishId) === targetQty) {
          pendingQtyRef.current.delete(dishId);
        }
      }
    });
  }, [refresh]);

  const adjustQuantity = (item: CartItem, delta: number) => {
    const baseQty = pendingQtyRef.current.get(item.dish_id) ?? item.quantity;
    const nextQty = Math.max(0, baseQty + delta);
    sendQuantityPatch(item.dish_id, nextQty);
  };

  const handleRetry = () => {
    if (failedPatch) {
      sendQuantityPatch(failedPatch.dish_id, failedPatch.targetQty);
      return;
    }
    setErrorState(EMPTY_CART_ERROR);
    void refresh({ force: true });
  };

  const error = errorState.message;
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
              <button type="button" className="mt-2 font-semibold underline" onClick={handleRetry}>Retry</button>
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
                <div role="alert" data-testid="cart-error-banner" className="flex items-center justify-between gap-2 rounded-xl border border-[var(--tw-tomato)]/20 bg-[var(--tw-tomato)]/10 p-2.5 text-xs text-[var(--tw-tomato)]">
                  <span>{error}</span>
                  <div className="flex shrink-0 items-center gap-2">
                    <button type="button" className="font-semibold underline" onClick={handleRetry}>Retry</button>
                    <button type="button" aria-label="Dismiss cart error" className="px-1 font-bold" onClick={() => { setErrorState(EMPTY_CART_ERROR); setFailedPatch(null); }}>×</button>
                  </div>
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
          <div className="mb-2 flex items-center justify-between text-sm"><span className="text-[var(--tw-muted)]">Subtotal</span><strong className="tabular-nums">₹{cart?.subtotal ?? 0}</strong></div>
          <div className="mb-3 flex items-center justify-between text-xs"><span className="text-[var(--tw-muted)]">Delivery fee</span><strong className="tabular-nums">₹{cart?.delivery_fee ?? 0}</strong></div>
          <div className="mb-4 flex items-center justify-between border-t border-[var(--tw-line)] pt-3"><span className="text-sm text-[var(--tw-muted)]">Total</span><strong className="display-font text-[28px] tabular-nums">₹{cart?.total ?? 0}</strong></div>
          <Button
            className="w-full"
            tone="accent"
            aria-live="polite"
            disabled={initialLoading || previewing || Boolean(error && !cart?.items.length) || !cart?.items.length || !data?.is_orderable}
            onClick={() => { void onPreview(); setMobileOpen(false); }}
          >
            {previewing ? "Preparing preview…" : "Preview order"} <span aria-hidden="true">{previewing ? "…" : "→"}</span>
          </Button>
        </div>
      </aside>
    </>
  );
}
