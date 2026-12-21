"use client";

import { motion, useReducedMotion } from "motion/react";

export type TraceStatus = "running" | "complete" | "error";
export function ToolTrace({ label, status }: { label: string; status: TraceStatus }) {
  const reduceMotion = useReducedMotion();
  return (
    <div className="flex items-center gap-2 rounded-xl bg-[#1b1410]/[.045] px-3 py-2 text-xs text-[#655548]">
      {status === "running" ? (
        <motion.span
          aria-hidden
          className="h-1.5 w-7 rounded-full bg-[#fb8500]"
          animate={reduceMotion ? undefined : { opacity: [.35, 1, .35], scaleX: [.75, 1, .75] }}
          transition={{ duration: 1.1, repeat: Infinity }}
        />
      ) : status === "complete" ? (
        <span className="grid h-4 w-4 place-items-center rounded-full bg-[#2a9d8f] text-[10px] font-black text-white">✓</span>
      ) : (
        <span className="grid h-4 w-4 place-items-center rounded-full bg-[#e63946] text-[10px] font-black text-white">!</span>
      )}
      <span>{label}</span>
    </div>
  );
}
