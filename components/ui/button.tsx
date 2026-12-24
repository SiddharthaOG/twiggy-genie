"use client";
import type { ReactNode, MouseEventHandler } from "react";
import { motion, useReducedMotion } from "motion/react";

type Props = {
  children: ReactNode;
  tone?: "dark" | "saffron" | "light" | "outline";
  className?: string;
  disabled?: boolean;
  type?: "button" | "submit" | "reset";
  onClick?: MouseEventHandler<HTMLButtonElement>;
  "aria-label"?: string;
  title?: string;
  name?: string;
  value?: string | number;
  motionEnabled?: boolean;
  "data-testid"?: string;
};

const styles: Record<NonNullable<Props["tone"]>, string> = {
  dark: "bg-[var(--tw-action)] text-white hover:bg-[var(--tw-action-hover)]",
  saffron: "bg-[var(--tw-saffron)] text-[var(--tw-espresso)] hover:brightness-[.97]",
  light: "bg-[var(--tw-paper)] text-[var(--tw-espresso)] hover:bg-[var(--tw-cream-2)]",
  outline: "border border-[var(--tw-line)] bg-transparent text-[var(--tw-espresso)] hover:bg-[var(--tw-cream-2)]"
};

export function Button({ children, tone = "dark", className = "", disabled, motionEnabled = true, ...props }: Props) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.button
      whileHover={!motionEnabled || reduceMotion || disabled ? undefined : { y: -2, boxShadow: "0 11px 25px rgba(151,73,31,.18)" }}
      whileTap={!motionEnabled || reduceMotion || disabled ? undefined : { scale: .98 }}
      transition={{ type: "spring", stiffness: 520, damping: 34 }}
      disabled={disabled}
      className={"tw-button inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 " + styles[tone] + " " + className}
      {...props}
    >
      {children}
    </motion.button>
  );
}
