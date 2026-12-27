"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";

export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const reduceMotion = usePrefersReducedMotion();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname]);

  return (
    <AnimatePresence initial={false} mode="wait">
      <motion.div
        key={pathname}
        className="tw-route-page min-h-screen"
        initial={reduceMotion ? false : { opacity: 0, y: 16, clipPath: "inset(7% 0 0 0 round 24px)" }}
        animate={{ opacity: 1, y: 0, clipPath: "inset(0% 0 0 0 round 0px)" }}
        exit={reduceMotion ? undefined : { opacity: 0, y: -12, clipPath: "inset(0 0 100% 0)" }}
        transition={{ duration: reduceMotion ? 0 : 0.34, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
