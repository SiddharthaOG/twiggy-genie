"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export type OrderSnapshot = {
  order_id: string;
  status: string;
  placed_at: string;
  total: number;
  items: Array<{ name: string; quantity: number; unit_price: number }>;
  eta_minutes: number | null;
  can_cancel: boolean;
  timeline: Array<{ status: string; at: string }>;
  restaurant: { id?: string; name: string } | null;
};

export function PlacedOrderCard({ order }: { order: OrderSnapshot }) {
  const [data, setData] = useState(order);
  const [busy, setBusy] = useState<"track" | "cancel" | null>(null);
  const [error, setError] = useState("");

  async function loadLatest() {
    const response = await fetch("/api/orders/" + data.order_id, { cache: "no-store" });
    const body = await response.json() as OrderSnapshot & { error?: { message?: string } };
    if (!response.ok) throw new Error(body.error?.message ?? "Could not refresh this order.");
    setData(body);
  }

  async function track() {
    setBusy("track");
    setError("");
    try {
      await loadLatest();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not track this order.");
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    setBusy("cancel");
    setError("");
    try {
      const response = await fetch("/api/orders/" + data.order_id, { method: "DELETE" });
      const body = await response.json() as { error?: { message?: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "Could not cancel this order.");
      await loadLatest();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not cancel this order.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--tw-action)]/35 bg-[var(--tw-cream)] p-4" aria-live="polite">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="eyebrow text-[var(--tw-action)]">Order placed</p>
          <h3 className="display-font mt-1 text-2xl">{data.restaurant?.name ?? "Your order"}</h3>
          <p className="mt-1 text-[10px] text-[var(--tw-muted)]">Order ID: {data.order_id}</p>
        </div>
        <span data-testid="order-status" className="rounded-full bg-[var(--tw-basil)]/10 px-3 py-1 text-[10px] font-bold text-[var(--tw-basil)]">
          {data.status.replaceAll("_", " ")}
        </span>
      </div>

      <div className="mt-4 space-y-2">
        {data.items.map((item, index) => (
          <div key={index} className="flex justify-between gap-3 text-xs">
            <span>{item.quantity} × {item.name}</span>
            <strong>₹{item.quantity * item.unit_price}</strong>
          </div>
        ))}
      </div>

      <div className="mt-3 flex items-end justify-between border-t border-[var(--tw-line)] pt-3">
        <div>
          <p className="text-[10px] text-[var(--tw-muted)]">Estimated arrival</p>
          <p className="text-sm font-semibold">{data.eta_minutes === null ? "Unavailable" : data.eta_minutes + " minutes"}</p>
        </div>
        <strong className="display-font text-3xl">₹{data.total}</strong>
      </div>

      {data.timeline.length > 0 && (
        <div className="tw-order-timeline mt-3 flex flex-wrap gap-x-2 gap-y-2 text-[10px]">
          {data.timeline.map((step) => (
            <span key={step.status} className="tw-order-timeline-step"><span aria-hidden="true">â—</span>{step.status.replaceAll("_", " ")}</span>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button tone="dark" onClick={() => void track()} disabled={busy !== null}>
          {busy === "track" ? "Refreshing…" : "Track order →"}
        </Button>
        <Button data-testid="cancel-order" tone="outline" onClick={() => void cancel()} disabled={busy !== null || !data.can_cancel}>
          {busy === "cancel" ? "Cancelling…" : "Cancel order"}
        </Button>
        <Link href={"/orders/" + data.order_id} className="inline-flex items-center px-2 text-xs font-semibold underline underline-offset-4">
          Order details
        </Link>
      </div>
      {error && <p role="alert" className="mt-3 text-xs text-red-700">{error}</p>}
    </section>
  );
}
