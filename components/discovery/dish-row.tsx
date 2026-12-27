"use client";

import { useState } from "react";
import Image from "next/image";
import { ConstraintChip } from "@/components/ui/constraint-chip";
import { resolveDishImage } from "@/lib/client/food-imagery";
import type { MenuDish } from "./types";

export function DishRow({
  dish,
  orderable,
  onAdd,
  adding,
  restaurantCuisines
}: {
  dish: MenuDish;
  orderable: boolean;
  onAdd: (dishId: string, quantity: number) => void;
  adding: boolean;
  restaurantCuisines?: readonly string[];
}) {
  const [quantity, setQuantity] = useState(1);
  const [imgFailed, setImgFailed] = useState(false);
  const disabled = !orderable || !dish.compatible_with_profile || adding;
  const photo = resolveDishImage(dish.name, restaurantCuisines);
  const showPhoto = Boolean(photo && !imgFailed);

  return (
    <div className="flex flex-col justify-between gap-3 rounded-[18px] border border-[var(--tw-line)] bg-[var(--tw-paper)] p-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3.5">
        {showPhoto && photo && (
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-[14px] border border-[var(--tw-line)] bg-[var(--tw-cream-2)]">
            <Image
              src={photo.src}
              alt={`${dish.name} — ${photo.alt}`}
              fill
              loading="lazy"
              sizes="80px"
              className="object-cover"
              onError={() => setImgFailed(true)}
            />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-bold text-[var(--tw-espresso)]">{dish.name}</h4>
            <span className="text-sm font-bold tabular-nums text-[var(--tw-espresso)]">₹{dish.price}</span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <ConstraintChip tone={dish.veg ? "green" : "neutral"}>
              {dish.veg_type === "veg" ? "Veg" : dish.veg_type === "egg" ? "Egg" : "Non-veg"}
            </ConstraintChip>
            {dish.jain_friendly && <ConstraintChip tone="amber">Jain</ConstraintChip>}
            {dish.spice_level && (
              <ConstraintChip>{dish.spice_level} spice</ConstraintChip>
            )}
            <span className="text-[11px] text-[var(--tw-muted)] tabular-nums">
              {dish.prep_time_minutes} min prep
            </span>
          </div>

          {dish.allergens.length > 0 && (
            <p className="mt-1.5 text-[11px] text-[var(--tw-muted)]">
              Contains: {dish.allergens.join(", ")}
            </p>
          )}

          {!dish.compatible_with_profile && (
            <p className="mt-1.5 text-[11px] font-semibold text-[var(--tw-tomato)]">
              Filtered by your dietary or allergen rules
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div className="flex items-center rounded-full border border-[var(--tw-line)] bg-[var(--tw-cream)] p-0.5">
          <button
            type="button"
            disabled={disabled || quantity <= 1}
            aria-label={`Decrease quantity for ${dish.name}`}
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            className="grid h-8 w-8 place-items-center rounded-full text-sm font-bold text-[var(--tw-espresso)] disabled:opacity-40"
          >
            −
          </button>
          <span className="w-6 text-center text-xs font-bold tabular-nums">{quantity}</span>
          <button
            type="button"
            disabled={disabled || quantity >= 20}
            aria-label={`Increase quantity for ${dish.name}`}
            onClick={() => setQuantity((q) => Math.min(20, q + 1))}
            className="grid h-8 w-8 place-items-center rounded-full text-sm font-bold text-[var(--tw-espresso)] disabled:opacity-40"
          >
            +
          </button>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={() => onAdd(dish.id, quantity)}
          className="min-h-10 rounded-full bg-[var(--tw-espresso)] px-4 text-xs font-bold text-[var(--tw-paper)] transition-colors hover:bg-[var(--tw-action)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {adding ? "Adding…" : "Add"}
        </button>
      </div>
    </div>
  );
}
