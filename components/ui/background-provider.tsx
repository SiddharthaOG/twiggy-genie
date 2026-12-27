"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";
import { usePathname } from "next/navigation";
import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";
import {
  normalizePointer,
  resolveBackgroundMode,
  type BackgroundMode
} from "./background-config";

type BackgroundContextValue = {
  mode: BackgroundMode;
  reduceMotion: boolean;
  setPreviewActive: (active: boolean) => void;
  setPreloaderActive: (active: boolean) => void;
};

const BackgroundContext = createContext<BackgroundContextValue | null>(null);

const DEFAULT_CONTEXT: BackgroundContextValue = {
  mode: "default",
  reduceMotion: false,
  setPreviewActive: () => undefined,
  setPreloaderActive: () => undefined
};

export function useBackground(): BackgroundContextValue {
  return useContext(BackgroundContext) ?? DEFAULT_CONTEXT;
}

/**
 * Root-level background interaction controller.
 * Writes normalized pointer and scroll progress directly to CSS custom properties
 * on `document.documentElement` inside a single rAF-throttled loop so React never
 * re-renders on pointermove or scroll.
 */
export function BackgroundProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const reduceMotion = usePrefersReducedMotion();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [preloading, setPreloading] = useState(false);

  const mode = useMemo(
    () => resolveBackgroundMode(pathname, { preloading, previewOpen }),
    [pathname, preloading, previewOpen]
  );

  // Clear preview override automatically when navigating away from /genie
  useEffect(() => {
    if (!pathname?.startsWith("/genie") && previewOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPreviewOpen(false);
    }
  }, [pathname, previewOpen]);

  // Publish active mode as a CSS-hookable attribute on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.bgMode = mode;
  }, [mode]);

  // Coordinate pointer + scroll CSS custom properties with zero React re-renders
  useEffect(() => {
    const root = document.documentElement;
    const setNeutralVars = () => {
      root.style.setProperty("--bg-norm-x", "0");
      root.style.setProperty("--bg-norm-y", "0");
      root.style.setProperty("--bg-pointer-x", "50vw");
      root.style.setProperty("--bg-pointer-y", "50vh");
      root.style.setProperty("--bg-scroll-progress", "0");
    };

    if (reduceMotion) {
      setNeutralVars();
      return;
    }

    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.5;
    let curX = targetX;
    let curY = targetY;
    let rafId = 0;
    let active = !document.hidden;

    const writeScroll = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.max(0, Math.min(1, (window.scrollY || 0) / maxScroll));
      root.style.setProperty("--bg-scroll-progress", progress.toFixed(4));
    };

    const tick = () => {
      rafId = 0;
      if (!active) return;
      curX += (targetX - curX) * 0.14;
      curY += (targetY - curY) * 0.14;

      const norm = normalizePointer(curX, curY, window.innerWidth, window.innerHeight);
      root.style.setProperty("--bg-norm-x", norm.x.toFixed(4));
      root.style.setProperty("--bg-norm-y", norm.y.toFixed(4));
      root.style.setProperty("--bg-pointer-x", `${curX.toFixed(1)}px`);
      root.style.setProperty("--bg-pointer-y", `${curY.toFixed(1)}px`);

      if (Math.abs(targetX - curX) > 0.35 || Math.abs(targetY - curY) > 0.35) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const scheduleTick = () => {
      if (!active || rafId) return;
      rafId = window.requestAnimationFrame(tick);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      targetX = event.clientX;
      targetY = event.clientY;
      scheduleTick();
    };

    const onScroll = () => {
      writeScroll();
    };

    const onVisibility = () => {
      active = !document.hidden;
      if (!active && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (active) {
        writeScroll();
        scheduleTick();
      }
    };

    writeScroll();
    setNeutralVars();
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reduceMotion]);

  const setPreviewActive = useCallback((active: boolean) => {
    setPreviewOpen(active);
  }, []);

  const setPreloaderActive = useCallback((active: boolean) => {
    setPreloading(active);
  }, []);

  const value = useMemo<BackgroundContextValue>(
    () => ({ mode, reduceMotion, setPreviewActive, setPreloaderActive }),
    [mode, reduceMotion, setPreviewActive, setPreloaderActive]
  );

  return <BackgroundContext.Provider value={value}>{children}</BackgroundContext.Provider>;
}
