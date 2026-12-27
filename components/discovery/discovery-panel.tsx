"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RestaurantCard } from "./restaurant-card";
import { DishRow } from "./dish-row";
import { ConstraintChip } from "@/components/ui/constraint-chip";
import type { DiscoveryRestaurant, RestaurantMenuPayload } from "./types";

const CUISINE_FILTERS = ["All", "North Indian", "South Indian", "Biryani", "Chinese", "Street Food"];

type CartFeedback = {
  kind: "success" | "error";
  message: string;
} | null;

type PendingReplace = {
  dishId: string;
  quantity: number;
  message: string;
} | null;

function isAbortError(cause: unknown): boolean {
  return cause instanceof DOMException
    ? cause.name === "AbortError"
    : cause instanceof Error && cause.name === "AbortError";
}

export function DiscoveryPanel() {
  const restaurantRequestId = useRef(0);
  const menuRequestId = useRef(0);
  const restaurantAbortRef = useRef<AbortController | null>(null);
  const menuAbortRef = useRef<AbortController | null>(null);
  const [query, setQuery] = useState("");
  const [cuisine, setCuisine] = useState("All");
  const [vegOnly, setVegOnly] = useState(false);
  const [under300, setUnder300] = useState(false);
  const [spicy, setSpicy] = useState(false);
  const [restaurants, setRestaurants] = useState<DiscoveryRestaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menu, setMenu] = useState<RestaurantMenuPayload | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState("");
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [cartFeedback, setCartFeedback] = useState<CartFeedback>(null);
  const [pendingReplace, setPendingReplace] = useState<PendingReplace>(null);

  useEffect(() => {
    return () => {
      restaurantAbortRef.current?.abort();
      menuAbortRef.current?.abort();
    };
  }, []);

  const loadRestaurants = useCallback(async () => {
    restaurantAbortRef.current?.abort();
    const controller = new AbortController();
    restaurantAbortRef.current = controller;
    const requestId = ++restaurantRequestId.current;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (cuisine !== "All") params.set("cuisine", cuisine);
      if (vegOnly) params.set("veg_only", "true");
      if (under300) params.set("max_price", "300");
      if (spicy) params.set("spice", "spicy");
      params.set("open_now", "true");
      params.set("limit", "20");

      const response = await fetch(`/api/restaurants?${params.toString()}`, {
        cache: "no-store",
        signal: controller.signal
      });
      const body = await response.json() as { restaurants?: DiscoveryRestaurant[]; error?: { message?: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "Could not load kitchens.");
      if (requestId !== restaurantRequestId.current) return;
      setRestaurants(body.restaurants ?? []);
    } catch (cause) {
      if (isAbortError(cause) || requestId !== restaurantRequestId.current) return;
      setError(cause instanceof Error ? cause.message : "Could not load kitchens.");
    } finally {
      if (requestId === restaurantRequestId.current) setLoading(false);
    }
  }, [query, cuisine, vegOnly, under300, spicy]);

  useEffect(() => {
    restaurantAbortRef.current?.abort();
    restaurantRequestId.current += 1;
    const timer = window.setTimeout(() => {
      void loadRestaurants();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadRestaurants]);

  const openRestaurant = useCallback(async (id: string) => {
    menuAbortRef.current?.abort();
    const controller = new AbortController();
    menuAbortRef.current = controller;
    const requestId = ++menuRequestId.current;
    setSelectedId(id);
    setMenu(null);
    setMenuLoading(true);
    setMenuError("");
    setCartFeedback(null);
    setPendingReplace(null);
    try {
      const response = await fetch(`/api/restaurants/${encodeURIComponent(id)}`, {
        cache: "no-store",
        signal: controller.signal
      });
      const body = await response.json() as RestaurantMenuPayload & { error?: { message?: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "Could not load menu.");
      if (requestId !== menuRequestId.current) return;
      setMenu(body);
    } catch (cause) {
      if (isAbortError(cause) || requestId !== menuRequestId.current) return;
      setMenuError(cause instanceof Error ? cause.message : "Could not load menu.");
    } finally {
      if (requestId === menuRequestId.current) setMenuLoading(false);
    }
  }, []);

  const handleAddDish = useCallback(async (dishId: string, quantity: number, replaceCart = false) => {
    setAddingDishId(dishId);
    setCartFeedback(null);
    if (replaceCart) setPendingReplace(null);
    try {
      const response = await fetch("/api/cart", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dish_id: dishId,
          quantity,
          mode: "add",
          ...(replaceCart ? { replace_cart: true } : {})
        })
      });
      const body = await response.json() as { error?: { code?: string; message?: string } };
      if (!response.ok) {
        if (response.status === 409 && body.error?.code === "CART_RESTAURANT_MISMATCH" && !replaceCart) {
          setPendingReplace({
            dishId,
            quantity,
            message: body.error?.message ?? "Your basket contains items from another restaurant. Replace it to add this dish?"
          });
          return;
        }
        throw new Error(body.error?.message ?? "Could not add dish to basket.");
      }
      setCartFeedback({ kind: "success", message: replaceCart ? "Basket replaced and dish added." : "Added to your basket." });
      window.dispatchEvent(new CustomEvent("twiggy:cart-updated", { detail: body }));
    } catch (cause) {
      setCartFeedback({
        kind: "error",
        message: cause instanceof Error ? cause.message : "Could not add dish to basket."
      });
    } finally {
      setAddingDishId(null);
    }
  }, []);

  if (selectedId) {
    return (
      <section className="card flex min-h-[min(74vh,780px)] flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--tw-line)] bg-[var(--tw-paper)] px-5 py-4">
          <button
            type="button"
            onClick={() => {
              menuAbortRef.current?.abort();
              menuRequestId.current += 1;
              setSelectedId(null);
              setMenu(null);
              setMenuError("");
              setCartFeedback(null);
              setPendingReplace(null);
            }}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[var(--tw-line)] bg-[var(--tw-cream)] px-4 text-xs font-bold text-[var(--tw-espresso)] transition-colors hover:border-[var(--tw-action)]"
          >
            <span aria-hidden="true">←</span> All kitchens
          </button>
          {menu?.restaurant && (
            <span className="text-xs font-semibold tabular-nums text-[var(--tw-muted)]">
              ★ {menu.restaurant.rating.toFixed(1)} · {menu.restaurant.eta_minutes !== null ? `${menu.restaurant.eta_minutes} min` : "ETA unavailable"}
            </span>
          )}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
          {menuLoading ? (
            <div className="space-y-3" role="status" aria-live="polite">
              <div className="h-8 w-56 rounded-full tw-tool-trace-progress" />
              <div className="h-24 rounded-2xl bg-[var(--tw-cream)]" />
              <div className="h-24 rounded-2xl bg-[var(--tw-cream)]" />
            </div>
          ) : menuError ? (
            <div role="alert" className="rounded-2xl border border-[var(--tw-tomato)]/25 bg-[var(--tw-tomato)]/10 p-4 text-sm text-[var(--tw-tomato)]">
              <p>{menuError}</p>
              <button type="button" onClick={() => void openRestaurant(selectedId)} className="mt-2 font-bold underline">Retry</button>
            </div>
          ) : menu ? (
            <>
              <div className="border-b border-[var(--tw-line)] pb-4">
                <p className="eyebrow text-[var(--tw-action)]">{menu.restaurant.cuisine.join(" · ")}</p>
                <h2 className="display-font mt-1 text-3xl text-[var(--tw-espresso)]">{menu.restaurant.name}</h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  <ConstraintChip tone={menu.is_orderable ? "green" : "amber"}>
                    {menu.is_orderable ? "Open for orders" : menu.blocked_reason === "NOT_SERVICEABLE" ? "Outside your service city" : "Currently closed"}
                  </ConstraintChip>
                  <ConstraintChip>{menu.dishes.length} dishes</ConstraintChip>
                </div>
                {pendingReplace && (
                  <div
                    role="alert"
                    className="mt-3 rounded-xl border border-[var(--tw-tomato)]/25 bg-[var(--tw-tomato)]/10 px-3 py-3 text-xs text-[var(--tw-espresso)]"
                  >
                    <p className="font-semibold text-[var(--tw-tomato)]">{pendingReplace.message}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleAddDish(pendingReplace.dishId, pendingReplace.quantity, true)}
                        className="rounded-full bg-[var(--tw-espresso)] px-3 py-1.5 font-bold text-[var(--tw-paper)] hover:bg-[var(--tw-action)]"
                      >
                        Replace basket
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingReplace(null)}
                        className="rounded-full border border-[var(--tw-line)] bg-[var(--tw-paper)] px-3 py-1.5 font-semibold text-[var(--tw-cocoa)]"
                      >
                        Keep current basket
                      </button>
                    </div>
                  </div>
                )}
                {cartFeedback && cartFeedback.kind === "success" && (
                  <p role="status" className="mt-3 rounded-xl bg-[var(--tw-cream-2)] px-3 py-2 text-xs font-semibold text-[var(--tw-espresso)]">
                    {cartFeedback.message}
                  </p>
                )}
                {cartFeedback && cartFeedback.kind === "error" && (
                  <p role="alert" className="mt-3 rounded-xl border border-[var(--tw-tomato)]/25 bg-[var(--tw-tomato)]/10 px-3 py-2 text-xs font-semibold text-[var(--tw-tomato)]">
                    {cartFeedback.message}
                  </p>
                )}
              </div>

              <div className="space-y-3">
                {menu.dishes.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-[var(--tw-line)] p-5 text-center text-sm text-[var(--tw-muted)]">No menu items are available right now.</p>
                ) : menu.dishes.map((dish) => (
                  <DishRow
                    key={dish.id}
                    dish={dish}
                    restaurantCuisines={menu.restaurant.cuisine}
                    orderable={menu.is_orderable}
                    adding={addingDishId === dish.id}
                    onAdd={(dishId, qty) => void handleAddDish(dishId, qty)}
                  />
                ))}
              </div>
            </>
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <section className="card flex min-h-[min(74vh,780px)] flex-col overflow-hidden">
      <div className="space-y-3 border-b border-[var(--tw-line)] bg-[var(--tw-paper)] px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="eyebrow text-[var(--tw-action)]">Kitchen discovery</p>
            <h2 className="display-font mt-0.5 text-2xl text-[var(--tw-espresso)]">Explore menus</h2>
          </div>
          <span className="text-xs text-[var(--tw-muted)] tabular-nums">
            {loading ? "Searching…" : `${restaurants.length} ${restaurants.length === 1 ? "kitchen" : "kitchens"}`}
          </span>
        </div>

        <input
          type="search"
          aria-label="Search restaurants or dishes"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search kitchens, biryani, dosa, paneer…"
          className="input text-sm"
        />

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Cuisine filters">
          {CUISINE_FILTERS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={cuisine === item}
              onClick={() => setCuisine(item)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                cuisine === item
                  ? "border-[var(--tw-espresso)] bg-[var(--tw-espresso)] text-[var(--tw-paper)]"
                  : "border-[var(--tw-line)] bg-[var(--tw-cream)] text-[var(--tw-cocoa)] hover:border-[var(--tw-action)]"
              }`}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Dietary and price filters">
          <button
            type="button"
            aria-pressed={vegOnly}
            onClick={() => setVegOnly((v) => !v)}
            className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
              vegOnly ? "border-[var(--tw-basil)] bg-[var(--tw-basil)] text-white" : "border-[var(--tw-line)] bg-white text-[var(--tw-cocoa)]"
            }`}
          >
            Veg only
          </button>
          <button
            type="button"
            aria-pressed={under300}
            onClick={() => setUnder300((v) => !v)}
            className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
              under300 ? "border-[var(--tw-action)] bg-[var(--tw-action)] text-white" : "border-[var(--tw-line)] bg-white text-[var(--tw-cocoa)]"
            }`}
          >
            Under ₹300
          </button>
          <button
            type="button"
            aria-pressed={spicy}
            onClick={() => setSpicy((v) => !v)}
            className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
              spicy ? "border-[var(--tw-tomato)] bg-[var(--tw-tomato)] text-white" : "border-[var(--tw-line)] bg-white text-[var(--tw-cocoa)]"
            }`}
          >
            Spicy
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 sm:p-6">
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2" role="status" aria-live="polite">
            <div className="h-56 rounded-[22px] bg-[var(--tw-cream)]" />
            <div className="h-56 rounded-[22px] bg-[var(--tw-cream)]" />
            <div className="h-56 rounded-[22px] bg-[var(--tw-cream)]" />
            <div className="h-56 rounded-[22px] bg-[var(--tw-cream)]" />
          </div>
        ) : error ? (
          <div role="alert" className="rounded-2xl border border-[var(--tw-tomato)]/25 bg-[var(--tw-tomato)]/10 p-5 text-sm text-[var(--tw-tomato)]">
            <p>{error}</p>
            <button type="button" onClick={() => void loadRestaurants()} className="mt-2 font-bold underline">Retry</button>
          </div>
        ) : restaurants.length === 0 ? (
          <div className="grid min-h-60 place-items-center rounded-2xl border border-dashed border-[var(--tw-line)] p-8 text-center">
            <div>
              <p className="display-font text-2xl text-[var(--tw-espresso)]">No matching kitchens</p>
              <p className="mt-2 text-xs text-[var(--tw-muted)]">Try clearing a filter or broadening your search.</p>
              <button
                type="button"
                onClick={() => { setQuery(""); setCuisine("All"); setVegOnly(false); setUnder300(false); setSpicy(false); }}
                className="mt-4 rounded-full bg-[var(--tw-espresso)] px-4 py-2 text-xs font-bold text-white"
              >
                Reset filters
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {restaurants.map((restaurant) => (
              <RestaurantCard
                key={restaurant.id}
                restaurant={restaurant}
                onSelect={(id) => void openRestaurant(id)}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
