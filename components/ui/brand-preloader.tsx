"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useBackground } from "./background-provider";
import { TwiggyMark } from "./brand";

const SESSION_KEY = "twiggy:preloader-seen";
const MIN_DISPLAY_MS = 650;
const HARD_MAX_MS = 2200;
const EXIT_ANIMATION_MS = 420;

export function BrandPreloader() {
  const [visible, setVisible] = useState(false);
  const reduceMotion = useReducedMotion();
  const { setPreloaderActive } = useBackground();

  useEffect(() => {
    if (reduceMotion) return;
    try {
      if (window.sessionStorage.getItem(SESSION_KEY) === "1") return;
      window.sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      return;
    }

    const start = performance.now();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVisible(true);
    setPreloaderActive(true);

    let done = false;
    const hide = () => {
      if (done) return;
      done = true;
      setVisible(false);
      setPreloaderActive(false);
    };

    const maxTimer = window.setTimeout(hide, HARD_MAX_MS - EXIT_ANIMATION_MS);
    let minTimer: number | undefined;

    const onReady = () => {
      const elapsed = performance.now() - start;
      const remaining = Math.max(0, MIN_DISPLAY_MS - elapsed);
      minTimer = window.setTimeout(hide, remaining);
    };

    if (document.readyState === "complete") {
      onReady();
    } else {
      window.addEventListener("load", onReady, { once: true });
    }

    return () => {
      done = true;
      setPreloaderActive(false);
      window.clearTimeout(maxTimer);
      if (minTimer !== undefined) window.clearTimeout(minTimer);
      window.removeEventListener("load", onReady);
    };
  }, [reduceMotion, setPreloaderActive]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="status"
          aria-live="polite"
          aria-label="Loading Twiggy Genie"
          initial={{ opacity: 1, clipPath: "polygon(0 0%, 100% 0%, 100% 100%, 0 100%)" }}
          exit={{
            opacity: 0,
            clipPath: "polygon(0 0%, 100% 0%, 100% 0%, 0 12%)",
            transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] }
          }}
          className="pointer-events-none fixed inset-0 z-[100] grid place-items-center bg-[var(--tw-cream)]/92 backdrop-blur-[2px]"
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center gap-4"
          >
            <div className="relative grid h-20 w-20 place-items-center rounded-[26px] bg-[var(--tw-espresso)] shadow-[0_24px_60px_rgba(31,23,18,.22)]">
              <TwiggyMark className="h-11 w-11" animated />
            </div>
            <div className="flex flex-col items-center gap-1">
              <span className="display-font text-3xl tracking-tight text-[var(--tw-espresso)]">
                twiggy
              </span>
              <span className="eyebrow text-[10px] text-[var(--tw-action)]">
                genie · preparing your table
              </span>
            </div>
            <div className="h-[2px] w-28 overflow-hidden rounded-full bg-[var(--tw-espresso)]/10">
              <div className="tw-tool-trace-progress h-full w-full" />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
