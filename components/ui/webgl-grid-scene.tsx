"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { BACKGROUND_PROFILES, type BackgroundMode, clampDpr } from "./background-config";

type WebGLGridSceneProps = {
  mode: BackgroundMode;
  reduceMotion: boolean;
};

const GRID_CAMERA_DISTANCE = 54;
const GRID_WALL_X = -1.4;

const vertexShader = `
uniform float uTime;
uniform vec2 uPointer;
uniform float uPointerActive;
uniform float uMotion;
varying vec2 vGrid;

void main() {
  vec3 displaced = position;
  vec2 gridPosition = position.yz;
  vec2 pointerDelta = gridPosition - uPointer;
  float pointerDistance = length(pointerDelta);
  float influence = exp(-pointerDistance * pointerDistance / 105.0) * uPointerActive;

  // The pointer pushes the vertical wall toward the camera, with ripples travelling outwards.
  float ripple = sin(pointerDistance * 0.48 - uTime * 1.65)
    * exp(-pointerDistance * 0.035) * influence;
  float ambientWave = sin(gridPosition.x * 0.075 + uTime * 0.20)
    * cos(gridPosition.y * 0.085 - uTime * 0.17);

  displaced.x += influence * 1.35 + ripple * 0.32 + ambientWave * 0.14 * uMotion;

  vGrid = gridPosition;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
}
`;

const fragmentShader = `
uniform float uLineOpacity;
uniform float uDotOpacity;
uniform float uGlowOpacity;
uniform float uPointerActive;
uniform vec2 uPointer;
uniform vec3 uLineColor;
uniform vec3 uAccentColor;
varying vec2 vGrid;

void main() {
  const float spacing = 2.6;
  vec2 cell = abs(fract(vGrid / spacing + 0.5) - 0.5);
  float lineDistance = min(cell.x, cell.y);
  float lineWidth = max(max(fwidth(vGrid.x / spacing), fwidth(vGrid.y / spacing)) * 0.95, 0.0025);
  float gridLine = 1.0 - smoothstep(lineWidth, lineWidth + 0.012, lineDistance);

  vec2 nearestIntersection = cell * spacing;
  float intersectionDistance = length(nearestIntersection);
  float dotPoint = 1.0 - smoothstep(0.045, 0.15, intersectionDistance);

  float pointerDistance = distance(vGrid, uPointer);
  float pointerGlow = exp(-pointerDistance * pointerDistance / 82.0) * uPointerActive;

  // Let the lower edge of the wall dissolve gently into the page.
  float verticalFade = smoothstep(-52.0, -16.0, vGrid.x);
  float alpha = (gridLine * uLineOpacity + dotPoint * uDotOpacity
    + pointerGlow * uGlowOpacity * 0.22) * verticalFade;

  vec3 color = mix(uLineColor, uAccentColor, clamp(pointerGlow * 0.92 + dotPoint * 0.10, 0.0, 1.0));
  color += uAccentColor * pointerGlow * 0.12;

  if (alpha < 0.004) discard;
  gl_FragColor = vec4(color, min(alpha, 0.58));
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
    renderer.setPixelRatio(clampDpr(window.devicePixelRatio || 1, window.matchMedia("(pointer: coarse)").matches));

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(46, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 180);
    camera.position.set(GRID_CAMERA_DISTANCE, 0, 0);
    camera.lookAt(0, 0, 0);

    // PlaneGeometry starts in XY; rotate it into a vertical YZ wall facing the X-axis camera.
    const geometry = new THREE.PlaneGeometry(132, 112, 220, 186);
    geometry.rotateY(Math.PI / 2);

    const pointer = new THREE.Vector2(0, 0);
    const pointerTarget = new THREE.Vector2(0, 0);
    const uniforms = {
      uTime: { value: 0 },
      uPointer: { value: pointer },
      uPointerActive: { value: 0 },
      uMotion: { value: reduceMotion ? 0 : 1 },
      uLineOpacity: { value: profile.lineOpacity * 2.0 },
      uDotOpacity: { value: profile.dotOpacity * 1.65 },
      uGlowOpacity: { value: profile.glowOpacity * 1.8 },
      uLineColor: { value: new THREE.Color(0x514238) },
      uAccentColor: { value: new THREE.Color(0xc87827) }
    };

    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false
    });

    const grid = new THREE.Mesh(geometry, material);
    grid.position.x = GRID_WALL_X;
    scene.add(grid);

    const wallPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), -GRID_WALL_X);
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const hitPoint = new THREE.Vector3();

    let pageVisible = !document.hidden;
    let frameId = 0;
    let lastFrame = 0;
    let elapsed = 0;
    let disposed = false;

    const resize = () => {
      const width = Math.max(1, window.innerWidth);
      const height = Math.max(1, window.innerHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (reduceMotion) renderer.render(scene, camera);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      pointerNdc.set(
        (event.clientX / window.innerWidth) * 2 - 1,
        -(event.clientY / window.innerHeight) * 2 + 1
      );
      raycaster.setFromCamera(pointerNdc, camera);
      if (raycaster.ray.intersectPlane(wallPlane, hitPoint)) {
        pointerTarget.set(hitPoint.y, hitPoint.z);

        uniforms.uPointerActive.value = 1;
      }
    };

    const onPointerLeave = () => {

      uniforms.uPointerActive.value = 0;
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
      if (pageVisible && !reduceMotion) scheduleFrame();
      else if (frameId) {
        window.cancelAnimationFrame(frameId);
        frameId = 0;
      }
    };

    const render = (timestamp: number) => {
      frameId = 0;
      if (disposed || !pageVisible) return;
      if (timestamp - lastFrame < 30) {
        scheduleFrame();
        return;
      }

      const delta = lastFrame ? Math.min((timestamp - lastFrame) / 1000, 0.05) : 1 / 30;
      lastFrame = timestamp;
      elapsed += delta;
      uniforms.uTime.value = elapsed;
      pointer.lerp(pointerTarget, 0.085);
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
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      scene.remove(grid);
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
      data-plane="yz"
      data-camera-distance={GRID_CAMERA_DISTANCE}
      className="tw-webgl-grid-canvas pointer-events-none fixed inset-0 h-full w-full"
    />
  );
}
