"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";

/**
 * Lightweight, GPU-composited ambient depth layer.
 * Uses organic ceramic/linen shadows and restrained parallax on desktop fine pointers
 * without spinning up heavy WebGL contexts or competing with editorial photography.
 */
export function AmbientBackdrop() {
  const reduceMotion = useReducedMotion();
  const layerARef = useRef<HTMLDivElement | null>(null);
  const layerBRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (reduceMotion || typeof window === "undefined") return;
    if (!window.matchMedia("(pointer: fine)").matches) return;

    let rafId = 0;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let active = !document.hidden;

    const animate = () => {
      if (!active) return;
      currentX += (targetX - currentX) * 0.05;
      currentY += (targetY - currentY) * 0.05;
      if (layerARef.current) {
        layerARef.current.style.transform = `translate3d(${currentX * 18}px, ${currentY * 14}px, 0)`;
      }
      if (layerBRef.current) {
        layerBRef.current.style.transform = `translate3d(${currentX * -14}px, ${currentY * -12}px, 0)`;
      }
      rafId = window.requestAnimationFrame(animate);
    };

    const onMove = (event: PointerEvent) => {
      targetX = event.clientX / window.innerWidth - 0.5;
      targetY = event.clientY / window.innerHeight - 0.5;
    };

    const onVisibility = () => {
      active = !document.hidden;
      if (active) {
        rafId = window.requestAnimationFrame(animate);
      } else {
        window.cancelAnimationFrame(rafId);
      }
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    if (active) rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reduceMotion]);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div
        ref={layerARef}
        className="tw-ambient-orb absolute -left-24 top-12 h-[34rem] w-[34rem] rounded-full opacity-55 blur-3xl will-change-transform"
        style={{
          background:
            "radial-gradient(circle at 40% 40%, rgba(246, 179, 61, 0.22), rgba(243, 232, 215, 0.08) 58%, transparent 72%)"
        }}
      />
      <div
        ref={layerBRef}
        className="tw-ambient-orb tw-ambient-orb-delayed absolute -right-28 bottom-10 h-[32rem] w-[32rem] rounded-full opacity-45 blur-3xl will-change-transform"
        style={{
          background:
            "radial-gradient(circle at 55% 45%, rgba(46, 125, 91, 0.14), rgba(247, 235, 221, 0.06) 60%, transparent 75%)"
        }}
      />
    </div>
  );
}
