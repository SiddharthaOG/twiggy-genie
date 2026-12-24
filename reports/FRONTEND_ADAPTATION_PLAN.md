# Frontend Adaptation Plan — Twiggy Genie

## Read-only reference inspection
Inspected `C:\Users\Sidha\Downloads\DigitalFittingRoom\frontend` without changing it. Relevant patterns observed:

- **Loader:** `src/components/Loader.tsx` uses a progress source, a separate hard watchdog, and a clipped polygon reveal. The watchdog prevents a stalled asset/timeline from trapping the user.
- **Page/scroll motion:** `src/hooks/useEditorialMotion.ts` uses ScrollTrigger/SplitText for masked line reveals, refreshes after fonts load, scopes animation cleanup, and disables continuous motion under reduced-motion preferences.
- **Scene composition:** `src/components/FittingRoomCanvas.tsx` keeps one Canvas and mounts multiple tracked `View` scenes, uses Suspense, adjusts DPR/shadows for mobile, and separates camera motion from lighting.
- **Particle motion:** `src/components/MorphSystem.tsx` centralizes particle geometry/uniforms, updates motion in `useFrame`, uses refs for pointer state, and disposes GPU resources.
- **Guardrails:** the reference includes explicit reduced-motion hooks/tests, pointer-interaction regression tests, mobile visual checks, and cleanup on unmount.

## Reuse
- Readiness-aware, bounded first-visit reveal with visible progress and a non-blocking fallback.
- Mask/rising-sheet language for route transitions and chapter entrances.
- Editorial serif hierarchy, tight sans-serif UI labels, restrained motion, and scroll chapters.
- Single-scene composition principles, low-DPR mobile treatment, pointer events that never block controls, and explicit reduced-motion behavior.
- Animation lifecycle discipline: scoped effects, listener cleanup, and resource disposal.

## Adapt for food
- Replace garment/body morphs with a CSS plate-and-orbit still life, steam wisps, and restrained spice/ingredient accents. Keep ambience decorative and behind content.
- Make the six-step product journey a scroll-linked sequence: Discover → Choose → Basket → Preview → Confirm → Track.
- Make Genie a two-column dining workspace: conversation and tool trace beside a sticky basket; on mobile, keep chat full-width and expose the basket as a bottom sheet.
- Keep order confirmation, tracking, cancellation, cart synchronization, chat hydration, language preferences, and server policy untouched.

## Skip
- The garment try-on models, body meshes, 50,000-point morph shader, MediaPipe, camera/try-on pipeline, and heavy WebGL scene.
- Lenis as a global scroll replacement; native scrolling is more predictable for transactional forms and chat.
- Autoplay video/audio and any animation that hides a control or delays a critical ordering action.

## Performance and accessibility budgets
- First-visit reveal: hard cap below 2.2 seconds; skip when reduced motion is requested or the session has already seen it.
- UI transitions: roughly 240–420 ms; long-form reveals can be slower but should run once.
- Reduced motion: remove non-essential animation and preserve immediate visibility.
- Canvas/WebGL is not required for the first rebuild. Any future 3D scene must be lazy-loaded, decorative, DPR-capped on mobile, and non-blocking.
- Preserve semantic headings, keyboard focus, readable contrast, and touch targets.
