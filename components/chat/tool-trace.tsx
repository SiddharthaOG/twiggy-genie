"use client";

import { motion, useReducedMotion } from "motion/react";

export type TraceStatus = "running" | "complete" | "error";
export function ToolTrace({ label, status }: { label: string; status: TraceStatus }) {
  const reduceMotion = useReducedMotion();
  return (
    <div className="flex items-center gap-2 rounded-xl bg-[var(--tw-espresso)]/[.045] px-3 py-2 text-xs text-[var(--tw-cocoa)]">
      {status === "running" ? (
        <motion.span
          aria-hidden
          className="h-1.5 w-7 rounded-full bg-[var(--tw-action)]"
          animate={reduceMotion ? undefined : { opacity: [.35, 1, .35], scaleX: [.75, 1, .75] }}
          transition={{ duration: 1.1, repeat: Infinity }}
        />
      ) : status === "complete" ? (
        <span className="grid h-4 w-4 place-items-center rounded-full bg-[var(--tw-basil)] text-[10px] font-black text-white">✓</span>
      ) : (
        <span className="grid h-4 w-4 place-items-center rounded-full bg-[var(--tw-tomato)] text-[10px] font-black text-white">!</span>
      )}
      <span>{label}</span>
    </div>
  );
}
