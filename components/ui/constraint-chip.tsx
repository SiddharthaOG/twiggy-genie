"use client";

import { motion, useReducedMotion } from "motion/react";

export function ConstraintChip({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "green" | "amber" }) {
  const reduceMotion = useReducedMotion();
  const colors = tone === "green" ? "bg-[var(--tw-basil)]/10 text-[var(--tw-basil)]"
    : tone === "amber" ? "bg-[var(--tw-action)]/12 text-[var(--tw-action-hover)]"
    : "bg-[var(--tw-espresso)]/5 text-[var(--tw-cocoa)]";
  return (
    <motion.span
      initial={reduceMotion ? false : { opacity: 0, y: 5, scale: .96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 420, damping: 24 }}
      className={`inline-flex items-center rounded-full px-3 py-1.5 text-xs font-semibold ${colors}`}
    >
      {children}
    </motion.span>
  );
}
