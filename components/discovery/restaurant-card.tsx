"use client";

import { ConstraintChip } from "@/components/ui/constraint-chip";
import type { DiscoveryRestaurant } from "./types";

export function RestaurantCard({
  restaurant,
  onSelect
}: {
  restaurant: DiscoveryRestaurant;
  onSelect: (id: string) => void;
}) {
  return (
    <article className="group flex flex-col justify-between rounded-[22px] border border-[var(--tw-line)] bg-[var(--tw-paper)] p-5 transition-colors hover:border-[var(--tw-action)]/45">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow text-[var(--tw-muted)]">
              {restaurant.cuisine.join(" · ")}
            </p>
            <h3 className="display-font mt-1.5 text-2xl leading-tight text-[var(--tw-espresso)]">
              {restaurant.name}
            </h3>
          </div>
          <span
            className="shrink-0 rounded-full border border-[var(--tw-line)] bg-[var(--tw-cream)] px-2.5 py-1 text-xs font-bold tabular-nums text-[var(--tw-espresso)]"
            aria-label={`Rated ${restaurant.rating.toFixed(1)} out of 5`}
          >
            ★ {restaurant.rating.toFixed(1)}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--tw-cocoa)]">
          <span className="tabular-nums font-semibold">{restaurant.eta_minutes} min</span>
          <span aria-hidden="true" className="text-[var(--tw-line)]">·</span>
          <span>From ₹{restaurant.min_dish_price}</span>
          <span aria-hidden="true" className="text-[var(--tw-line)]">·</span>
          <span className={restaurant.is_open ? "font-semibold text-[var(--tw-basil)]" : "font-semibold text-[var(--tw-tomato)]"}>
            {restaurant.is_open ? "Open now" : "Closed"}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {restaurant.veg && <ConstraintChip tone="green">Veg options</ConstraintChip>}
          {restaurant.jain_friendly && <ConstraintChip tone="amber">Jain friendly</ConstraintChip>}
          {restaurant.price_band && <ConstraintChip>{restaurant.price_band}</ConstraintChip>}
        </div>

        {restaurant.menu_preview.length > 0 && (
          <ul className="mt-4 space-y-1.5 border-t border-[var(--tw-line)] pt-3">
            {restaurant.menu_preview.slice(0, 3).map((dish) => (
              <li key={dish.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate text-[var(--tw-cocoa)]">{dish.name}</span>
                <span className="shrink-0 font-semibold tabular-nums text-[var(--tw-espresso)]">₹{dish.price}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <button
        type="button"
        onClick={() => onSelect(restaurant.id)}
        className="mt-4 inline-flex min-h-11 w-full items-center justify-between rounded-full border border-[var(--tw-line)] bg-[var(--tw-cream)] px-4 text-xs font-bold text-[var(--tw-espresso)] transition-colors group-hover:border-[var(--tw-action)] group-hover:bg-[var(--tw-espresso)] group-hover:text-[var(--tw-paper)]"
      >
        <span>Explore menu</span>
        <span aria-hidden="true">→</span>
      </button>
    </article>
  );
}
