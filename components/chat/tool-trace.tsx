"use client";

export type TraceStatus = "running" | "complete" | "error";

const HUMAN_TOOL_LABELS: Record<string, string> = {
  search_restaurants: "Searching nearby kitchens",
  get_restaurant_menu: "Reading the menu",
  view_cart: "Checking your basket",
  add_to_cart: "Updating your basket",
  preview_order: "Preparing your order preview",
  place_order: "Placing your order",
  track_order: "Checking order status",
  cancel_order: "Updating cancellation status",
  list_orders: "Looking up recent orders"
};

export function formatToolLabel(raw: string): string {
  const key = raw.trim().toLowerCase().replaceAll(" ", "_");
  if (HUMAN_TOOL_LABELS[key]) return HUMAN_TOOL_LABELS[key];
  return raw.replaceAll("_", " ");
}

export function ToolTrace({ label, status }: { label: string; status: TraceStatus }) {
  const displayLabel = formatToolLabel(label);
  return (
    <div className="flex items-center gap-2 rounded-xl bg-[var(--tw-espresso)]/[.045] px-3 py-2 text-xs text-[var(--tw-cocoa)]">
      {status === "running" ? (
        <span
          aria-hidden="true"
          className="tw-tool-trace-progress h-1.5 w-8 rounded-full"
        />
      ) : status === "complete" ? (
        <span className="grid h-4 w-4 place-items-center rounded-full bg-[var(--tw-basil)] text-[10px] font-black text-white" aria-hidden="true">✓</span>
      ) : (
        <span className="grid h-4 w-4 place-items-center rounded-full bg-[var(--tw-tomato)] text-[10px] font-black text-white" aria-hidden="true">!</span>
      )}
      <span>{displayLabel}</span>
    </div>
  );
}
