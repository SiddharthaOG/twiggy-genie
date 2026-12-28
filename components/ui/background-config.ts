export type BackgroundMode = "landing" | "preloader" | "concierge" | "checkout" | "default";

export type BackgroundProfile = {
  gridSpacing: number;
  lineOpacity: number;
  dotOpacity: number;
  glowOpacity: number;
  distortionRadius: number;
  distortionStrength: number;
  parallaxStrength: number;
  lineColorRgb: string;
  dotColorRgb: string;
  accentColorRgb: string;
  orbOpacity: number;
  showDiagonals: boolean;
};

/**
 * Shared route profiles and warm editorial palette for the ambient background renderers.
 * Espresso / cocoa fine lines with restrained ember-saffron cursor warmth.
 */
const ESPRESSO_RGB = "31, 23, 18";
const COCOA_RGB = "78, 61, 50";
const EMBER_RGB = "194, 65, 12";
const SAFFRON_RGB = "246, 179, 61";

export const BACKGROUND_PROFILES: Record<BackgroundMode, BackgroundProfile> = {
  landing: {
    gridSpacing: 56,
    lineOpacity: 0.085,
    dotOpacity: 0.2,
    glowOpacity: 0.14,
    distortionRadius: 195,
    distortionStrength: 13,
    parallaxStrength: 14,
    lineColorRgb: ESPRESSO_RGB,
    dotColorRgb: COCOA_RGB,
    accentColorRgb: EMBER_RGB,
    orbOpacity: 0.55,
    showDiagonals: true
  },
  preloader: {
    gridSpacing: 56,
    lineOpacity: 0.1,
    dotOpacity: 0.24,
    glowOpacity: 0.12,
    distortionRadius: 150,
    distortionStrength: 6,
    parallaxStrength: 6,
    lineColorRgb: ESPRESSO_RGB,
    dotColorRgb: EMBER_RGB,
    accentColorRgb: SAFFRON_RGB,
    orbOpacity: 0.45,
    showDiagonals: true
  },
  concierge: {
    gridSpacing: 64,
    lineOpacity: 0.075,
    dotOpacity: 0.16,
    glowOpacity: 0.09,
    distortionRadius: 175,
    distortionStrength: 10,
    parallaxStrength: 6,
    lineColorRgb: ESPRESSO_RGB,
    dotColorRgb: COCOA_RGB,
    accentColorRgb: SAFFRON_RGB,
    orbOpacity: 0.34,
    showDiagonals: false
  },
  checkout: {
    gridSpacing: 72,
    lineOpacity: 0.022,
    dotOpacity: 0.055,
    glowOpacity: 0.02,
    distortionRadius: 110,
    distortionStrength: 2,
    parallaxStrength: 2,
    lineColorRgb: ESPRESSO_RGB,
    dotColorRgb: COCOA_RGB,
    accentColorRgb: SAFFRON_RGB,
    orbOpacity: 0.2,
    showDiagonals: false
  },
  default: {
    gridSpacing: 60,
    lineOpacity: 0.055,
    dotOpacity: 0.13,
    glowOpacity: 0.075,
    distortionRadius: 170,
    distortionStrength: 8,
    parallaxStrength: 8,
    lineColorRgb: ESPRESSO_RGB,
    dotColorRgb: COCOA_RGB,
    accentColorRgb: EMBER_RGB,
    orbOpacity: 0.4,
    showDiagonals: false
  }
};

export type BackgroundModeContext = {
  preloading?: boolean;
  previewOpen?: boolean;
};

/**
 * Resolves the appropriate background restraint level from the active route and UI state.
 * Priority: preloader -> checkout/preview -> landing -> concierge -> default.
 */
export function resolveBackgroundMode(
  pathname: string | null | undefined,
  context: BackgroundModeContext = {}
): BackgroundMode {
  if (context.preloading) return "preloader";
  if (context.previewOpen) return "checkout";

  const path = (pathname ?? "/").split("?")[0] || "/";
  if (path === "/") return "landing";
  if (path.startsWith("/orders")) return "checkout";
  if (path.startsWith("/genie")) return "concierge";
  return "default";
}

export function clampDpr(devicePixelRatio: number, isCoarsePointer = false): number {
  const safe = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const maxDpr = isCoarsePointer ? 1.5 : 2;
  return Math.min(safe, maxDpr);
}

export function normalizePointer(
  clientX: number,
  clientY: number,
  viewportWidth: number,
  viewportHeight: number
): { x: number; y: number } {
  const w = viewportWidth > 0 ? viewportWidth : 1;
  const h = viewportHeight > 0 ? viewportHeight : 1;
  const nx = Math.max(-0.5, Math.min(0.5, clientX / w - 0.5));
  const ny = Math.max(-0.5, Math.min(0.5, clientY / h - 0.5));
  return { x: nx, y: ny };
}

/**
 * Pure allocation-friendly displacement helper returning smooth radial pull/push factor [0..1].
 */
export function computeInfluence(dist: number, radius: number): number {
  if (radius <= 0 || dist >= radius) return 0;
  const t = 1 - dist / radius;
  return t * t;
}

export function computeNodeOffset(
  dx: number,
  dy: number,
  radius: number,
  strength: number,
  out: { ox: number; oy: number; influence: number }
): void {
  const distSq = dx * dx + dy * dy;
  const radiusSq = radius * radius;
  if (distSq >= radiusSq || distSq === 0) {
    out.ox = 0;
    out.oy = 0;
    out.influence = 0;
    return;
  }
  const dist = Math.sqrt(distSq);
  const influence = computeInfluence(dist, radius);
  const mag = influence * strength;
  out.ox = (dx / dist) * mag;
  out.oy = (dy / dist) * mag;
  out.influence = influence;
}
