"use client";

import { BACKGROUND_PROFILES } from "./background-config";
import { useBackground } from "./background-provider";
import { WebGLGridScene } from "./webgl-grid-scene";

/**
 * One root-mounted WebGL environment shared by every route.
 * The warm CSS grid remains a deliberate fallback when WebGL is unavailable.
 */
export function AmbientBackdrop() {
  const { mode, reduceMotion } = useBackground();
  const profile = BACKGROUND_PROFILES[mode];
  const orbShift = reduceMotion ? 0 : profile.parallaxStrength * 1.25;

  return (
    <div
      aria-hidden="true"
      data-component="ambient-backdrop"
      data-bg-mode={mode}
      className="tw-ambient-backdrop tw-vector-grid-fallback pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      <div
        className="tw-ambient-orb tw-bg-orb-a absolute -left-24 top-12 h-[34rem] w-[34rem] rounded-full blur-3xl transition-opacity duration-700 will-change-transform"
        style={{
          opacity: profile.orbOpacity,
          ["--tw-orb-shift" as string]: `${orbShift}px`,
          backgroundImage:
            "radial-gradient(circle at 40% 40%, rgba(246, 179, 61, 0.22), rgba(243, 232, 215, 0.08) 58%, transparent 72%)"
        }}
      />
      <div
        className="tw-ambient-orb tw-ambient-orb-delayed tw-bg-orb-b absolute -right-28 bottom-10 h-[32rem] w-[32rem] rounded-full blur-3xl transition-opacity duration-700 will-change-transform"
        style={{
          opacity: profile.orbOpacity * 0.82,
          ["--tw-orb-shift" as string]: `${-orbShift * 0.8}px`,
          backgroundImage:
            "radial-gradient(circle at 55% 45%, rgba(46, 125, 91, 0.14), rgba(247, 235, 221, 0.06) 60%, transparent 75%)"
        }}
      />
      <WebGLGridScene mode={mode} reduceMotion={reduceMotion} />
    </div>
  );
}
