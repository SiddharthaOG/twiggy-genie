"use client";

import { motion, useReducedMotion } from "motion/react";

export function ConstraintChip({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "green" | "amber" }) {
  const reduceMotion = useReducedMotion();
  const colors = tone === "green" ? "bg-[#2a9d8f]/10 text-[#267c72]"
    : tone === "amber" ? "bg-[#fb8500]/12 text-[#9b4b00]"
    : "bg-[#1b1410]/5 text-[#655548]";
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
