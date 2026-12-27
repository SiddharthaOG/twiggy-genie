"use client";

import { useEffect, useRef } from "react";
import {
  BACKGROUND_PROFILES,
  clampDpr,
  computeNodeOffset,
  type BackgroundMode
} from "./background-config";

type VectorGridCanvasProps = {
  mode: BackgroundMode;
  reduceMotion: boolean;
};

/**
 * Lightweight, full-viewport Canvas 2D vector grid renderer.
 * - Pre-computes grid coordinates on resize (no per-frame heap allocations).
 * - Smoothly interpolates mode intensity on route/state changes.
 * - Pauses rendering when the tab is hidden or pointer is idle after settling.
 * - Renders a single crisp static frame when prefers-reduced-motion is enabled.
 */
export function VectorGridCanvas({ mode, reduceMotion }: VectorGridCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef<BackgroundMode>(mode);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === "undefined") return;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d", { alpha: true });
    } catch {
      return;
    }
    if (!ctx) return;

    const coarseMedia = window.matchMedia("(pointer: coarse)");
    const isTouchDevice = coarseMedia.matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let cols = 0;
    let rows = 0;
    let activeSpacing = BACKGROUND_PROFILES[modeRef.current].gridSpacing;

    // Pre-allocated flat Float32Arrays for displaced grid vertices (zero GC churn per frame)
    let baseX = new Float32Array(0);
    let baseY = new Float32Array(0);
    let curX = new Float32Array(0);
    let curY = new Float32Array(0);
    let curInf = new Float32Array(0);
    const offsetScratch = { ox: 0, oy: 0, influence: 0 };

    // Smoothly interpolated profile state
    const initial = BACKGROUND_PROFILES[modeRef.current];
    let lineOpacity = initial.lineOpacity;
    let dotOpacity = initial.dotOpacity;
    let glowOpacity = initial.glowOpacity;
    let distortionRadius = initial.distortionRadius;
    let distortionStrength = initial.distortionStrength;
    let parallaxStrength = initial.parallaxStrength;

    // Pointer & scroll state (in viewport px)
    let targetPx = -9999;
    let targetPy = -9999;
    let currentPx = -9999;
    let currentPy = -9999;
    let pointerActive = false;
    let targetNormX = 0;
    let targetNormY = 0;
    let currentNormX = 0;
    let currentNormY = 0;
    let currentScrollY = window.scrollY || 0;
    let targetScrollY = currentScrollY;

    let rafId = 0;
    let tabVisible = !document.hidden;
    let needsFrame = true;
    let introProgress = modeRef.current === "preloader" ? 0 : 1;

    const rebuildGrid = (spacing: number) => {
      activeSpacing = spacing;
      const pad = spacing;
      cols = Math.ceil((width + pad * 2) / spacing) + 1;
      rows = Math.ceil((height + pad * 2) / spacing) + 1;
      const total = cols * rows;
      baseX = new Float32Array(total);
      baseY = new Float32Array(total);
      curX = new Float32Array(total);
      curY = new Float32Array(total);
      curInf = new Float32Array(total);

      const offsetX = ((width % spacing) - spacing) * 0.5;
      const offsetY = ((height % spacing) - spacing) * 0.5;
      let idx = 0;
      for (let r = 0; r < rows; r++) {
        const y = offsetY + (r - 1) * spacing;
        for (let c = 0; c < cols; c++) {
          const x = offsetX + (c - 1) * spacing;
          baseX[idx] = x;
          baseY[idx] = y;
          curX[idx] = x;
          curY[idx] = y;
          curInf[idx] = 0;
          idx++;
        }
      }
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = clampDpr(window.devicePixelRatio || 1, coarseMedia.matches);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      rebuildGrid(BACKGROUND_PROFILES[modeRef.current].gridSpacing);
      needsFrame = true;
    };

    const drawFrame = (isStatic: boolean) => {
      const profile = BACKGROUND_PROFILES[modeRef.current];
      if (Math.abs(activeSpacing - profile.gridSpacing) >= 1) {
        rebuildGrid(profile.gridSpacing);
      }

      // Smoothly ease visual intensity between modes
      const modeLerp = isStatic ? 1 : 0.08;
      lineOpacity += (profile.lineOpacity - lineOpacity) * modeLerp;
      dotOpacity += (profile.dotOpacity - dotOpacity) * modeLerp;
      glowOpacity += (profile.glowOpacity - glowOpacity) * modeLerp;
      distortionRadius += (profile.distortionRadius - distortionRadius) * modeLerp;
      distortionStrength += (profile.distortionStrength - distortionStrength) * modeLerp;
      parallaxStrength += (profile.parallaxStrength - parallaxStrength) * modeLerp;

      if (introProgress < 1) {
        introProgress = isStatic ? 1 : Math.min(1, introProgress + 0.045);
      }

      // Ease pointer & scroll
      if (!isStatic && !isTouchDevice) {
        currentPx += (targetPx - currentPx) * 0.14;
        currentPy += (targetPy - currentPy) * 0.14;
        currentNormX += (targetNormX - currentNormX) * 0.06;
        currentNormY += (targetNormY - currentNormY) * 0.06;
      }
      currentScrollY += (targetScrollY - currentScrollY) * (isStatic ? 1 : 0.1);

      const shiftX = isStatic || isTouchDevice ? 0 : -currentNormX * parallaxStrength;
      const shiftY =
        (isStatic || isTouchDevice ? 0 : -currentNormY * parallaxStrength) -
        ((currentScrollY * 0.08) % activeSpacing);

      ctx!.clearRect(0, 0, width, height);

      // Subtle warm ember/saffron radial glow tracking pointer
      if (!isStatic && !isTouchDevice && pointerActive && glowOpacity > 0.004) {
        const gRadius = distortionRadius * 1.45;
        const grad = ctx!.createRadialGradient(
          currentPx,
          currentPy,
          0,
          currentPx,
          currentPy,
          gRadius
        );
        grad.addColorStop(0, `rgba(${profile.accentColorRgb}, ${glowOpacity * introProgress})`);
        grad.addColorStop(0.55, `rgba(246, 179, 61, ${glowOpacity * 0.25 * introProgress})`);
        grad.addColorStop(1, `rgba(${profile.accentColorRgb}, 0)`);
        ctx!.fillStyle = grad;
        ctx!.fillRect(0, 0, width, height);
      }

      // Update vertex positions
      const usePointer = !isStatic && !isTouchDevice && pointerActive;
      let maxDelta = 0;
      const total = cols * rows;
      for (let i = 0; i < total; i++) {
        const bx = baseX[i] + shiftX;
        const by = baseY[i] + shiftY;
        if (usePointer) {
          computeNodeOffset(bx - currentPx, by - currentPy, distortionRadius, distortionStrength, offsetScratch);
        } else {
          offsetScratch.ox = 0;
          offsetScratch.oy = 0;
          offsetScratch.influence = 0;
        }
        const tx = bx + offsetScratch.ox;
        const ty = by + offsetScratch.oy;
        curX[i] = tx;
        curY[i] = ty;
        const infDiff = Math.abs(offsetScratch.influence - curInf[i]);
        if (infDiff > maxDelta) maxDelta = infDiff;
        curInf[i] = offsetScratch.influence;
      }

      // Restrained diagonal architectural guide lines (landing & preloader only)
      if (profile.showDiagonals && lineOpacity > 0.01) {
        ctx!.save();
        ctx!.strokeStyle = `rgba(${profile.lineColorRgb}, ${(lineOpacity * 0.52 * introProgress).toFixed(4)})`;
        ctx!.lineWidth = 1;
        ctx!.beginPath();
        const diagOffset = (currentScrollY * 0.04) % (width * 0.5 || 400);
        ctx!.moveTo(width * 0.14 - diagOffset * 0.2, 0);
        ctx!.lineTo(width * 0.62 - diagOffset * 0.2, height);
        ctx!.moveTo(width * 0.72 + diagOffset * 0.15, 0);
        ctx!.lineTo(width * 1.1 + diagOffset * 0.15, height);
        ctx!.stroke();
        ctx!.restore();
      }

      // Draw fine vector grid lines
      ctx!.beginPath();
      ctx!.strokeStyle = `rgba(${profile.lineColorRgb}, ${(lineOpacity * introProgress).toFixed(4)})`;
      ctx!.lineWidth = 1;

      for (let r = 0; r < rows; r++) {
        const rowStart = r * cols;
        ctx!.moveTo(curX[rowStart], curY[rowStart]);
        for (let c = 1; c < cols; c++) {
          const i = rowStart + c;
          ctx!.lineTo(curX[i], curY[i]);
        }
      }
      for (let c = 0; c < cols; c++) {
        ctx!.moveTo(curX[c], curY[c]);
        for (let r = 1; r < rows; r++) {
          const i = r * cols + c;
          ctx!.lineTo(curX[i], curY[i]);
        }
      }
      ctx!.stroke();

      // Draw subtle intersection points
      const baseDotAlpha = dotOpacity * introProgress;
      if (baseDotAlpha > 0.005) {
        ctx!.fillStyle = `rgba(${profile.dotColorRgb}, ${baseDotAlpha.toFixed(4)})`;
        ctx!.beginPath();
        for (let i = 0; i < total; i++) {
          if (curInf[i] > 0.08) continue;
          ctx!.rect(curX[i] - 0.9, curY[i] - 0.9, 1.8, 1.8);
        }
        ctx!.fill();

        // Highlighted intersection points inside cursor radius
        if (usePointer) {
          for (let i = 0; i < total; i++) {
            const inf = curInf[i];
            if (inf <= 0.08) continue;
            const size = 1.8 + inf * 2.2;
            const alpha = Math.min(0.65, baseDotAlpha + inf * 0.35);
            ctx!.fillStyle = `rgba(${profile.accentColorRgb}, ${alpha.toFixed(4)})`;
            ctx!.beginPath();
            ctx!.arc(curX[i], curY[i], size * 0.55, 0, Math.PI * 2);
            ctx!.fill();
          }
        }
      }

      // Continue rAF only while animating / settling
      const modeSettled =
        Math.abs(profile.lineOpacity - lineOpacity) < 0.001 &&
        Math.abs(profile.dotOpacity - dotOpacity) < 0.001 &&
        Math.abs(profile.glowOpacity - glowOpacity) < 0.001 &&
        introProgress >= 1;
      const pointerSettled =
        !pointerActive ||
        (Math.abs(targetPx - currentPx) < 0.25 &&
          Math.abs(targetPy - currentPy) < 0.25 &&
          Math.abs(targetNormX - currentNormX) < 0.001 &&
          Math.abs(targetNormY - currentNormY) < 0.001);
      const scrollSettled = Math.abs(targetScrollY - currentScrollY) < 0.4;

      needsFrame = !(modeSettled && pointerSettled && scrollSettled && maxDelta < 0.01);
    };

    const scheduleLoop = () => {
      if (reduceMotion || !tabVisible || rafId) return;
      rafId = window.requestAnimationFrame(loop);
    };

    const loop = () => {
      rafId = 0;
      if (!tabVisible) return;
      drawFrame(false);
      if (needsFrame) {
        scheduleLoop();
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      if (!pointerActive) {
        currentPx = event.clientX;
        currentPy = event.clientY;
        pointerActive = true;
      }
      targetPx = event.clientX;
      targetPy = event.clientY;
      targetNormX = width > 0 ? event.clientX / width - 0.5 : 0;
      targetNormY = height > 0 ? event.clientY / height - 0.5 : 0;
      needsFrame = true;
      scheduleLoop();
    };

    const onPointerLeave = () => {
      pointerActive = false;
      targetNormX = 0;
      targetNormY = 0;
      needsFrame = true;
      scheduleLoop();
    };

    const onScroll = () => {
      targetScrollY = window.scrollY || 0;
      needsFrame = true;
      scheduleLoop();
    };

    const onVisibility = () => {
      tabVisible = !document.hidden;
      if (!tabVisible && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (tabVisible) {
        needsFrame = true;
        scheduleLoop();
      }
    };

    const onResize = () => {
      resize();
      if (reduceMotion) drawFrame(true);
      else scheduleLoop();
    };

    resize();
    if (reduceMotion) {
      drawFrame(true);
    } else {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.addEventListener("mouseleave", onPointerLeave);
      window.addEventListener("scroll", onScroll, { passive: true });
      document.addEventListener("visibilitychange", onVisibility);
      scheduleLoop();
    }
    window.addEventListener("resize", onResize, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("mouseleave", onPointerLeave);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reduceMotion]);

  // Trigger a smooth wake-up when mode changes
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event("scroll"));
  }, [mode]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-component="vector-grid"
      data-mode={mode}
      className="tw-vector-grid-canvas pointer-events-none fixed inset-0 h-full w-full"
    />
  );
}
