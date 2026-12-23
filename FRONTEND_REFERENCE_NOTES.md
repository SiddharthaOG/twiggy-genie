# DigitalFittingRoom — Frontend Reference Notes

## Inspection provenance

- Original project: `C:\Users\Sidha\Downloads\DigitalFittingRoom`
- Original Git state at inspection: clean `main`, HEAD `415035c`.
- Read-only reference copy: `C:\Users\Sidha\Downloads\_reference\DigitalFittingRoom`
- Copy contained 120 files (approximately 2.60 MB). Git metadata, worktrees, dependency folders, generated build/test output, and environment/secret files were excluded. The original folder was not edited.
- Main inspection scope: `frontend/src/App.tsx`, `components/`, `hooks/`, `lib/palette.ts`, `lib/api.ts`, `scene/`, `styles.css`, and `frontend/package.json`.
- This is a source review, not a fresh production build or Lighthouse run. The copy deliberately has no `node_modules`.

## Architecture and state management

The frontend is a React 19 / Vite application. The root `App` composes the Loader, navbar, interactive garment hero, editorial body/morph section, process cards, fitting studio, and footer. Root state is small: selected garment colour, loader visibility, selected photo and its object URL. Try-on workflow state is isolated in `useTryon`.

`useTryon` is the strongest reusable engineering reference. It models the flow as `idle → uploading → processing → done | error`, fetches the garment catalogue, creates a consented session, submits a try-on with an idempotency key, polls status, exposes structured error codes, and supports controlled retry/new-attempt/reset operations. It uses an operation counter to ignore stale async results, an `AbortController` for active requests, and explicit cleanup for polling timers. Photo object URLs are revoked when the selected file changes or the component unmounts.

Polling is 2.5 seconds with a 180-second timeout. A timeout or eligible server failure can retry once using the same session and idempotency key. The try-on result retains timing diagnostics and a nullable fit assessment rather than inventing a score when confidence is insufficient.

## Visual system and interaction patterns

- The current hero is `HeroAct1` (the older `Hero` component is not the active root composition). It pairs large editorial typography with a 3D garment view, restrained metadata, a pair of anchors, and interactive colour swatches.
- The process section uses three numbered cards — Discover, Personalise, Experience — with small CSS/SVG diagrams. The cards translate a complex product into three readable steps.
- The site uses DM Sans for UI, Cormorant Garamond for editorial display, Space Grotesk for compact display labels, and Geist Mono for technical metadata. Its own paper/ink/terracotta palette is defined in `styles.css` and `palette.ts`; do not copy those colours into Twiggy.
- Reusable visual language includes numbered section metadata, editorial captions, outlined control pills, fine dividers, and a clear distinction between product content and technical status copy.

## Motion and WebGL

The app combines Lenis, GSAP, ScrollTrigger and SplitText. `useEditorialMotion` owns scroll smoothing and reveal sequences; it scopes GSAP work to a context, removes listeners, kills triggers/tweens, reverts split text, destroys Lenis, and resets its scroll store on cleanup. Motion is disabled when `prefers-reduced-motion` is active. Magnetic pointer effects are limited to fine-pointer devices.

The active `GarmentView` uses one fixed R3F Canvas with two Drei `View` tracks, one for the hero garment and one for the later human/morph scene. The Canvas has a WebGL-unavailable fallback, suspense boundaries and a DPR cap of 1–1.6. The alternative `FittingRoomCanvas` reduces mobile DPR to 1–1.25 and disables shadows on mobile. The scene code includes camera movement along a Catmull–Rom path and a garment-to-human morph system. This is an intentional, product-specific visual system — not a general-purpose reason to put Three.js on every page.

The loader reads real GLTF progress from Drei's `useProgress`, preloads the garment/body models, shows a progress counter and hairline, then uses a clip-path reveal. It has a hard watchdog: 8 seconds normally and 4.5 seconds with reduced motion, plus a separate completion fallback. This is reliable against a stalled asset load, but it exceeds Twiggy's 2.5-second cap and should not be copied as-is.

## Responsive behaviour and accessibility

- CSS breakpoints include 1100px, 1000px, 700px, plus several height/pointer-specific rules.
- The custom cursor is hidden on small/coarse-pointer screens.
- The WebGL canvas is decorative to assistive technology (`aria-hidden`) and has a static fallback when WebGL is unavailable.
- The root main region is `inert` and `aria-hidden` while the loader is active; focus moves to the main content when it exits.
- The index overlay declares a modal dialog, moves focus to its close button, traps Tab/Shift+Tab, closes on Escape, restores focus on unmount and locks scrolling.
- The try-on UI uses explicit labels, a consent checkbox, status/error announcements, and meaningful image alternatives for user-visible results. Decorative art uses empty alt text or `aria-hidden`.
- Reduced-motion CSS disables animation/transition durations, while the JS hooks also avoid Lenis and GSAP transitions. This two-layer approach is worth retaining.

## Reuse, adapt, avoid

### Reuse

1. Keep complex async work behind a typed hook/state machine with explicit statuses and errors; use operation IDs and abort signals to reject stale work.
2. Keep consent and confirmation as real state gates, not decorative copy. Use stable idempotency keys for retried writes.
3. Let progress UI reflect actual work, but include an independent hard timeout and a static fallback.
4. Use numbered editorial process cards and compact metadata to explain multi-step journeys.
5. Keep essential controls in the DOM, outside WebGL, with keyboard focus states and real labels.
6. Scope animations and clean up every listener, timer, trigger and object URL.

### Adapt for Twiggy

- Use the same journey-led composition for the ordering story: discover, select, cart, preview, confirm, track. Each step needs a real state transition and a compact explanation.
- Use the DFR-style process-card rhythm, but present restaurant/menu/cart information in accessible HTML rather than embedding commerce controls in a scene.
- Borrow the split between display typography and calm UI typography, while keeping Twiggy's locked cream/espresso/action/saffron token palette.
- Consider one shared viewport-contained illustration only for the marketing route; keep /genie, /orders and API experiences lightweight.

### Avoid

- Do not transplant the 3D garment/human scene, assets, brand lockup, or DFR colour palette.
- Do not add R3F/Three.js, a second smooth-scroll library, or GSAP to Twiggy merely to reproduce the reference. Twiggy's current Motion stack remains the default.
- Do not copy the loader's 8s/4.5s watchdog; Twiggy's explicit preloader ceiling is 2.5 seconds.
- Do not import its direct `window.matchMedia` use in a hook initializer into an SSR route without making it hydration-safe.
- Do not let a canvas replace DOM content, labels, focus order or meaningful error states.
- Do not copy hard-coded literal colours from individual components into Twiggy; centralise the supplied tokens.

## Recommendation

The highest-value reuse is the **engineering pattern**, not the 3D effect: the controlled try-on state machine, cancellation/idempotency, progress/error reporting, reduced-motion handling, and keyboard-safe overlay. Twiggy can deliver a similarly coherent experience with much less GPU, network and interaction complexity.
