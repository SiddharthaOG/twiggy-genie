"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useBackground } from "./background-provider";
import { TwiggyMark } from "./brand";
import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";

const SESSION_KEY = "twiggy:preloader-seen";
const MIN_DISPLAY_MS = 650;
const HARD_MAX_MS = 2200;
const EXIT_ANIMATION_MS = 420;

export function BrandPreloader() {
  const [visible, setVisible] = useState(false);
  const startedRef = useRef(false);
  const startTimeRef = useRef(0);
  const dismissedRef = useRef(false);
  const reduceMotion = usePrefersReducedMotion();
  const { setPreloaderActive } = useBackground();

  const dismiss = useCallback(() => {
    dismissedRef.current = true;
    setVisible(false);
  }, []);

  useEffect(() => {
    if (reduceMotion || dismissedRef.current) return;

    // Guard sessionStorage check with startedRef so React Strict Mode's
    // double-invocation re-schedules exit timers instead of leaving visible stuck true.
    if (!startedRef.current) {
      try {
        if (window.sessionStorage.getItem(SESSION_KEY) === "1") return;
        window.sessionStorage.setItem(SESSION_KEY, "1");
      } catch {
        return;
      }
      startedRef.current = true;
      startTimeRef.current = performance.now();
    }

    setVisible(true);
    setPreloaderActive(true);

    let done = false;
    const hide = () => {
      if (done) return;
      done = true;
      dismissedRef.current = true;
      setVisible(false);
      setPreloaderActive(false);
    };

    const elapsed = performance.now() - startTimeRef.current;
    const remainingMax = Math.max(0, HARD_MAX_MS - EXIT_ANIMATION_MS - elapsed);
    const maxTimer = window.setTimeout(hide, remainingMax);
    let minTimer: number | undefined;

    const onReady = () => {
      const remaining = Math.max(0, MIN_DISPLAY_MS - (performance.now() - startTimeRef.current));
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
      {visible && !reduceMotion && (
        <motion.div
          role="status"
          aria-live="polite"
          aria-label="Loading Twiggy Genie"
          data-testid="brand-preloader"
          initial={{ opacity: 1, clipPath: "polygon(0 0%, 100% 0%, 100% 100%, 0 100%)" }}
          exit={{
            opacity: 0,
            clipPath: "polygon(0 0%, 100% 0%, 100% 0%, 0 12%)",
            transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] }
          }}
          className="fixed inset-0 z-[100] flex flex-col justify-between overflow-hidden bg-[var(--tw-dark)] text-[var(--tw-paper)]"
        >
          {/* Atmospheric editorial food backdrop with warm espresso vignette */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <motion.img
              src="/editorial/table-biryani.jpg"
              alt=""
              initial={{ scale: 1.06, opacity: 0.28 }}
              animate={{ scale: 1, opacity: 0.34 }}
              transition={{ duration: 1.8, ease: [0.22, 1, 0.36, 1] }}
              className="h-full w-full object-cover object-center"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 50% 42%, rgba(26, 20, 16, 0.56) 0%, rgba(18, 13, 10, 0.88) 72%, rgba(18, 13, 10, 0.96) 100%)"
              }}
            />
          </div>

          {/* Top bar with immediate Skip control */}
          <div className="relative z-10 flex items-center justify-between px-5 pt-5 sm:px-10 sm:pt-7">
            <span className="eyebrow text-[10px] text-[var(--tw-saffron)]/85">
              Hyderabad · Bengaluru · Mumbai · Delhi
            </span>
            <button
              type="button"
              onClick={dismiss}
              className="rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-[11px] font-semibold tracking-wide text-[var(--tw-paper)] backdrop-blur-md transition-colors hover:border-[var(--tw-saffron)]/60 hover:bg-white/20"
            >
              Skip →
            </button>
          </div>

          {/* Center editorial brand lockup */}
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.985 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 mx-auto flex max-w-lg flex-col items-center px-6 text-center"
          >
            <div className="relative grid h-20 w-20 place-items-center rounded-[26px] border border-[var(--tw-saffron)]/40 bg-[var(--tw-espresso)]/90 shadow-[0_24px_70px_rgba(0,0,0,.45),0_0_40px_rgba(246,179,61,.16)] sm:h-22 sm:w-22">
              <TwiggyMark className="h-11 w-11" animated />
            </div>

            <span className="display-font mt-6 text-5xl tracking-tight text-[var(--tw-paper)] sm:text-6xl">
              twiggy<span className="text-[var(--tw-saffron)]">.</span>
            </span>
            <span className="eyebrow mt-2 text-[10px] tracking-[0.26em] text-[var(--tw-saffron)]">
              genie · food, your way
            </span>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-[var(--tw-paper)]/72">
              Curated kitchens, verified diet & allergen rules, and your final say before every order.
            </p>
          </motion.div>

          {/* Bottom honest loading bar (no fabricated percentages) */}
          <div className="relative z-10 px-5 pb-6 sm:px-10 sm:pb-8">
            <div className="mx-auto flex max-w-md flex-col items-center gap-3">
              <div className="flex w-full items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--tw-paper)]/55">
                <span>Preparing your table</span>
                <span className="text-[var(--tw-saffron)]">Rules active</span>
              </div>
              <div className="h-[2px] w-full overflow-hidden rounded-full bg-white/15">
                <div className="tw-tool-trace-progress h-full w-full" />
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
