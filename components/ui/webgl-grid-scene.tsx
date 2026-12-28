"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { BACKGROUND_PROFILES, type BackgroundMode, clampDpr } from "./background-config";

type WebGLGridSceneProps = {
  mode: BackgroundMode;
  reduceMotion: boolean;
};

const vertexShader = `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const fragmentShader = `
precision highp float;

uniform float uTime;
uniform float uScroll;
uniform float uMotion;
uniform vec2 uResolution;
uniform vec2 uPointer;
uniform vec2 uPointerVel;
uniform float uPointerActive;
uniform float uLineOpacity;
uniform float uGlowOpacity;
uniform float uDistortStrength;
uniform float uShowDiagonals;
uniform float uIsConcierge;
uniform float uIsCheckout;
uniform vec3 uLineColor;
uniform vec3 uAccentColor;

varying vec2 vUv;

// Smooth screen-space anti-aliased line from a continuous periodic field.
float contourLine(float field, float freq, float thicknessPx) {
  float scaled = field * freq;
  float dist = abs(fract(scaled - 0.5) - 0.5);
  float grad = max(fwidth(scaled), 0.0001);
  float pxDist = dist / grad;
  return 1.0 - smoothstep(0.0, thicknessPx, pxDist);
}

// Soft single hairline from a signed distance value.
float singleHairline(float dist, float thicknessPx) {
  float grad = max(fwidth(dist), 0.0001);
  float pxDist = abs(dist) / grad;
  return 1.0 - smoothstep(0.0, thicknessPx, pxDist);
}

void main() {
  vec2 res = max(uResolution, vec2(1.0));
  float aspect = res.x / res.y;

  // Aspect-corrected normalized coordinates centered at (0, 0).
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
  vec2 ptr = (uPointer - 0.5) * vec2(aspect, 1.0);

  // Subtle scroll-linked parallax drift (vertical).
  float scrollOffset = uScroll * 0.24;

  // Wide, silky pointer wake (no tight thumbprint pinch).
  vec2 delta = p - ptr;
  float dist = length(delta);
  float radius = 0.56;
  float falloff = exp(-(dist * dist) / (radius * radius * 0.52));
  float wake = falloff * uPointerActive * uMotion;

  // Smooth directional push + gentle trailing velocity swirl.
  vec2 dir = dist > 0.0001 ? (delta / dist) : vec2(0.0);
  vec2 warped = p;
  warped -= dir * wake * (0.042 * uDistortStrength);
  warped -= uPointerVel * falloff * uPointerActive * 0.12 * uMotion;

  // Gentle organic breathing along two angled axes.
  float t = uTime * 0.16 * uMotion;
  vec2 q = vec2(
    warped.x * 0.92 + warped.y * 0.34,
    warped.y * 0.96 - warped.x * 0.22 + scrollOffset
  );

  // Layered harmonic scalar field -> smooth, architectural topographic ribbons.
  float f = q.y * 1.15;
  f += 0.32 * sin(q.x * 1.65 + t * 0.90 + sin(q.y * 1.10 - t * 0.45) * 0.65);
  f += 0.16 * sin(q.x * 2.85 - q.y * 1.35 - t * 0.62);
  f += 0.08 * cos(q.x * 0.95 + q.y * 2.15 + t * 0.48);

  // Subtle ripple carried outward by the silk wake.
  f += wake * 0.085 * sin(dist * 9.5 - uTime * 2.1);

  // Primary smooth contour ribbons (low density, crisp sub-pixel AA).
  float primaryLines = contourLine(f, 3.8, 1.55);

  // Secondary whisper-fine contour offset for depth (only faintly visible).
  float secondaryLines = contourLine(f + 0.13, 3.8, 1.05) * 0.42;

  // Optional editorial slanted guides on landing / preloader (Monument-inspired framing).
  float diagGuide = 0.0;
  if (uShowDiagonals > 0.5) {
    float slantA = (p.x * 0.38 + p.y) - 0.16 + scrollOffset * 0.18;
    float slantB = (p.x * 0.38 + p.y) + 0.54 + scrollOffset * 0.12;
    diagGuide = max(
      singleHairline(slantA, 1.25) * 0.52,
      singleHairline(slantB, 1.1) * 0.36
    );
  }

  float lines = max(max(primaryLines, secondaryLines), diagGuide);

  // Soft editorial quiet-zone masks so typography & UI sit on calm paper.
  // Landing: gently protects left-center hero copy while keeping outer margins & framing crisp.
  vec2 heroCenter = vec2((0.29 - 0.5) * aspect, 0.04);
  float heroDist = length((p - heroCenter) / vec2(0.56 * aspect, 0.62));
  float landingMask = mix(0.22, 1.0, smoothstep(0.18, 0.92, heroDist));

  // Concierge (/genie): calm center workspace, crisp contours along outer frame.
  float centerDist = length(p / vec2(0.52 * aspect, 0.68));
  float conciergeMask = mix(0.16, 1.0, smoothstep(0.12, 0.96, centerDist));

  // Checkout (/orders): whisper-quiet throughout.
  float checkoutMask = mix(0.18, 0.72, smoothstep(0.2, 1.0, centerDist));

  float contentMask = landingMask;
  contentMask = mix(contentMask, conciergeMask, uIsConcierge);
  contentMask = mix(contentMask, checkoutMask, uIsCheckout);

  // Outer viewport soft vignette so lines fade gracefully near top/bottom edges.
  float edgeFade = smoothstep(-0.56, -0.30, vUv.y - 0.5) * (1.0 - smoothstep(0.34, 0.58, vUv.y - 0.5));

  // Restrained ember-saffron warmth carried softly by the pointer wake.
  float warmMix = clamp(wake * 0.85, 0.0, 1.0);
  vec3 strokeColor = mix(uLineColor, uAccentColor, warmMix * 0.78);

  float lineAlpha = lines * uLineOpacity * (1.0 + warmMix * 0.42) * contentMask * (0.35 + 0.65 * edgeFade);
  float glowAlpha = wake * uGlowOpacity * 0.12 * contentMask;
  float alpha = min(lineAlpha + glowAlpha, 0.28);

  if (alpha < 0.002) discard;
  vec3 finalColor = mix(strokeColor, uAccentColor, glowAlpha / max(alpha, 0.0001) * 0.55);
  gl_FragColor = vec4(finalColor, alpha);
}
`;

export function WebGLGridScene({ mode, reduceMotion }: WebGLGridSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;

    const profile = BACKGROUND_PROFILES[mode];
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false
      });
    } catch {
      host.dataset.webglReady = "false";
      return;
    }

    host.dataset.webglReady = "true";
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(
      clampDpr(window.devicePixelRatio || 1, window.matchMedia("(pointer: coarse)").matches)
    );

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    // Fullscreen quad: zero vertex-mesh kinks, analytical fwidth AA per pixel.
    const geometry = new THREE.PlaneGeometry(2, 2);

    const parseRgb = (rgb: string) => {
      const parts = rgb.split(",").map((v) => Number(v.trim()) / 255);
      return new THREE.Color(parts[0] ?? 0.12, parts[1] ?? 0.09, parts[2] ?? 0.07);
    };

    const pointer = new THREE.Vector2(0.5, 0.5);
    const pointerTarget = new THREE.Vector2(0.5, 0.5);
    const pointerVel = new THREE.Vector2(0, 0);
    const prevPointer = new THREE.Vector2(0.5, 0.5);

    const uniforms = {
      uTime: { value: 0 },
      uScroll: { value: 0 },
      uMotion: { value: reduceMotion ? 0 : 1 },
      uResolution: { value: new THREE.Vector2(window.innerWidth, Math.max(1, window.innerHeight)) },
      uPointer: { value: pointer },
      uPointerVel: { value: pointerVel },
      uPointerActive: { value: 0 },
      uLineOpacity: { value: Math.max(0.032, profile.lineOpacity * 1.18) },
      uGlowOpacity: { value: profile.glowOpacity },
      uDistortStrength: { value: Math.min(1.6, profile.distortionStrength / 10) },
      uShowDiagonals: { value: profile.showDiagonals ? 1 : 0 },
      uIsConcierge: { value: mode === "concierge" ? 1 : 0 },
      uIsCheckout: { value: mode === "checkout" ? 1 : 0 },
      uLineColor: { value: parseRgb(profile.lineColorRgb) },
      uAccentColor: { value: parseRgb(profile.accentColorRgb) }
    };

    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false
    });

    const quad = new THREE.Mesh(geometry, material);
    scene.add(quad);

    let pageVisible = !document.hidden;
    let pointerInside = false;
    let scrollTarget = 0;
    let scrollCurrent = 0;
    let frameId = 0;
    let lastFrame = 0;
    let elapsed = 0;
    let disposed = false;

    const readScrollProgress = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scrollTarget = Math.max(0, Math.min(1, (window.scrollY || 0) / maxScroll));
    };

    const resize = () => {
      const width = Math.max(1, window.innerWidth);
      const height = Math.max(1, window.innerHeight);
      renderer.setSize(width, height, false);
      uniforms.uResolution.value.set(width, height);
      readScrollProgress();
      if (reduceMotion) {
        uniforms.uScroll.value = scrollTarget;
        renderer.render(scene, camera);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      pointerTarget.set(
        event.clientX / Math.max(1, window.innerWidth),
        1 - event.clientY / Math.max(1, window.innerHeight)
      );
      pointerInside = true;
    };

    const onPointerLeave = () => {
      pointerInside = false;
    };

    const onScroll = () => {
      readScrollProgress();
    };

    const onContextLost = (event: Event) => {
      event.preventDefault();
      host.dataset.webglReady = "false";
      if (frameId) {
        window.cancelAnimationFrame(frameId);
        frameId = 0;
      }
    };

    const onContextRestored = () => {
      host.dataset.webglReady = "true";
      if (reduceMotion) renderer.render(scene, camera);
      else scheduleFrame();
    };

    const onVisibility = () => {
      pageVisible = !document.hidden;
      if (pageVisible && !reduceMotion) {
        lastFrame = 0;
        scheduleFrame();
      } else if (frameId) {
        window.cancelAnimationFrame(frameId);
        frameId = 0;
      }
    };

    const render = (timestamp: number) => {
      frameId = 0;
      if (disposed || !pageVisible) return;

      const delta = lastFrame ? Math.min((timestamp - lastFrame) / 1000, 0.05) : 1 / 60;
      lastFrame = timestamp;
      elapsed += delta;

      // Frame-rate independent smooth exponential damping (silky at 60/120/144Hz).
      const pointerEase = 1 - Math.exp(-delta * 5.2);
      const activeEase = 1 - Math.exp(-delta * 3.8);
      const scrollEase = 1 - Math.exp(-delta * 6.0);

      prevPointer.copy(pointer);
      pointer.lerp(pointerTarget, pointerEase);

      const vx = (pointer.x - prevPointer.x) / Math.max(delta, 0.008);
      const vy = (pointer.y - prevPointer.y) / Math.max(delta, 0.008);
      pointerVel.x += (Math.max(-1.2, Math.min(1.2, vx)) - pointerVel.x) * (1 - Math.exp(-delta * 7.5));
      pointerVel.y += (Math.max(-1.2, Math.min(1.2, vy)) - pointerVel.y) * (1 - Math.exp(-delta * 7.5));

      const activeTarget = pointerInside ? 1 : 0;
      uniforms.uPointerActive.value += (activeTarget - uniforms.uPointerActive.value) * activeEase;

      scrollCurrent += (scrollTarget - scrollCurrent) * scrollEase;
      uniforms.uScroll.value = scrollCurrent;
      uniforms.uTime.value = elapsed;

      renderer.render(scene, camera);
      scheduleFrame();
    };

    function scheduleFrame() {
      if (!reduceMotion && pageVisible && !frameId) {
        frameId = window.requestAnimationFrame(render);
      }
    }

    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);

    resize();
    if (!reduceMotion) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.addEventListener("pointerleave", onPointerLeave);
      window.addEventListener("scroll", onScroll, { passive: true });
      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("resize", resize, { passive: true });
      scheduleFrame();
    } else {
      renderer.render(scene, camera);
      window.addEventListener("resize", resize, { passive: true });
    }

    return () => {
      disposed = true;
      if (frameId) window.cancelAnimationFrame(frameId);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      scene.remove(quad);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      host.dataset.webglReady = "false";
    };
  }, [mode, reduceMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-component="webgl-grid"
      data-mode={mode}
      data-style="editorial-contour"
      className="tw-webgl-grid-canvas pointer-events-none fixed inset-0 h-full w-full"
    />
  );
}
