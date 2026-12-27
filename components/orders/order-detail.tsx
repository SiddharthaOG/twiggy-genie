"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { orderStatusToneClass } from "@/components/orders/placed-order-card";
import { INITIAL_CANCEL_STATE, reduceCancelState } from "@/components/orders/cancel-state";

type Detail = {
  order_id: string;
  status: string;
  placed_at: string;
  total: number;
  items: Array<{ name: string; quantity: number; unit_price: number }>;
  eta_minutes: number | null;
  can_cancel: boolean;
  timeline: Array<{ status: string; at: string }>;
  restaurant: { name: string } | null;
};

export function OrderDetail({ id }: { id: string }) {
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cancelState, setCancelState] = useState(INITIAL_CANCEL_STATE);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/orders/" + id, { cache: "no-store" });
    const body = await response.json() as Detail & { error?: { message?: string } };
    if (!response.ok) throw new Error(body.error?.message ?? "Order not found.");
    setData(body);
  }, [id]);

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh().catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : "Could not load order.");
    });
    const timer = window.setInterval(() => {
      void refresh().catch(() => undefined);
    }, 10000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [refresh]);

  async function cancel() {
    if (busy || !data?.can_cancel) return;
    setCancelState((prev) => reduceCancelState(prev, { type: "SUBMIT" }, data.can_cancel));
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/orders/" + id, { method: "DELETE" });
      const body = await response.json() as { error?: { message?: string } };
      if (!response.ok) throw new Error(body.error?.message ?? "Could not cancel order.");
      setCancelState((prev) => reduceCancelState(prev, { type: "SUCCESS" }, data.can_cancel));
      await refresh();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not cancel order.";
      setCancelState((prev) => reduceCancelState(prev, { type: "FAIL", message }, data.can_cancel));
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) return <div className="card p-6 text-sm text-[var(--tw-tomato)]">{error}</div>;
  if (!data) return <div className="card p-6 text-sm text-[var(--tw-muted)]">Tracking your order…</div>;

  const statuses = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
  const reached = new Set(data.timeline.map((entry) => entry.status));

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <section className="card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="eyebrow text-[var(--tw-action)]">Live order status</p>
          <span className={"rounded-full px-3 py-1 text-[10px] font-bold " + orderStatusToneClass(data.status)}>
            {data.status.replaceAll("_", " ")}
          </span>
        </div>
        <h2 data-testid="order-status" className="display-font mt-2 text-4xl">{data.status.replaceAll("_", " ")}</h2>
        <p className="mt-2 text-sm text-[var(--tw-muted)]">
          {data.restaurant?.name ?? "Twiggy restaurant"} · {data.eta_minutes === null ? "ETA unavailable" : data.eta_minutes + " min estimate"}
        </p>
        <p className="mt-1 text-[10px] text-[var(--tw-muted)]">Order ID: {data.order_id}</p>

        <div className="mt-8 space-y-4">
          {statuses.map((status, index) => {
            const reachedAt = data.timeline.find((entry) => entry.status === status)?.at;
            return (
              <div key={status} className="flex items-center gap-3">
                <span className={"grid h-8 w-8 place-items-center rounded-full text-xs font-bold " + (reached.has(status) ? "bg-[var(--tw-basil)] text-white" : "bg-[var(--tw-espresso)]/5 text-[var(--tw-muted)]")}>
                  {reached.has(status) ? "✓" : index + 1}
                </span>
                <div className="flex-1">
                  <p className={"text-sm font-semibold " + (reached.has(status) ? "text-[var(--tw-espresso)]" : "text-[var(--tw-muted)]")}>{status.replaceAll("_", " ")}</p>
                  <p className="text-[10px] text-[var(--tw-muted)]">{reachedAt ? new Date(reachedAt).toLocaleTimeString("en-IN") : "Waiting"}</p>
                </div>
              </div>
            );
          })}
          {(data.status === "CANCELLED" || data.status === "FAILED") && (
            <p className="rounded-xl bg-[var(--tw-tomato)]/10 p-3 text-xs font-semibold text-[var(--tw-tomato)]">
              {data.status === "CANCELLED" ? "This order was cancelled." : "This order could not be completed."}
            </p>
          )}
        </div>
      </section>

      <aside className="card h-fit p-5">
        <p className="eyebrow text-[var(--tw-muted)]">Order summary</p>
        <p className="mt-2 text-sm font-semibold">{data.restaurant?.name ?? "Your order"}</p>
        <div className="mt-4 space-y-2">
          {data.items.map((item, index) => (
            <div key={index} className="flex justify-between gap-3 text-xs">
              <span>{item.quantity} × {item.name}</span>
              <strong>₹{item.quantity * item.unit_price}</strong>
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-between border-t border-[var(--tw-line)] pt-3">
          <span className="text-xs text-[var(--tw-muted)]">Total</span>
          <strong className="display-font text-2xl">₹{data.total}</strong>
        </div>
        <p className="mt-4 text-sm leading-6">Order updates refresh automatically while this page is open.</p>
        {data.can_cancel ? (
          !cancelState.confirming ? (
            <Button data-testid="cancel-order" tone="outline" className="mt-5 w-full" disabled={busy} onClick={() => setCancelState((prev) => reduceCancelState(prev, { type: "REQUEST_CONFIRM" }, data.can_cancel))}>
              Cancel?
            </Button>
          ) : (
            <div className="mt-5 flex flex-col gap-2" role="group" aria-label="Confirm order cancellation">
              <Button
                data-testid="confirm-cancel-order"
                tone="dark"
                className="w-full bg-[var(--tw-tomato)] text-white hover:brightness-95"
                disabled={busy}
                onClick={() => void cancel()}
              >
                {busy ? "Cancelling…" : "Yes, cancel"}
              </Button>
              <Button data-testid="abort-cancel-order" tone="outline" className="w-full" disabled={busy} onClick={() => setCancelState((prev) => reduceCancelState(prev, { type: "ABORT" }, data.can_cancel))}>
                Keep order
              </Button>
            </div>
          )
        ) : (
          <p className="mt-4 text-xs text-[var(--tw-muted)]">Cancellation is no longer available for this order.</p>
        )}
        {error && <p role="alert" className="mt-3 text-xs text-[var(--tw-tomato)]">{error}</p>}
        <Link href="/orders" className="mt-4 block text-center text-xs font-bold underline underline-offset-4">All orders</Link>
        <Link href="/genie" className="mt-2 block text-center text-xs font-bold underline underline-offset-4">Ask Genie again</Link>
      </aside>
    </div>
  );
}
