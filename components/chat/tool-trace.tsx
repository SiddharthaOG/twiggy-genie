"use client";

export type TraceStatus = "running" | "complete" | "error";

export function ToolTrace({ label, status }: { label: string; status: TraceStatus }) {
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
      <span>{label}</span>
    </div>
  );
}
