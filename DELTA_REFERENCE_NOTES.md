# Delta Cafés — Design and Motion Reference Notes

## Reference scope

- Live site reviewed: https://deltacafes.com/en
- Supporting pages reviewed: Coffee Cycle, History, and Delta Quiz.
- This is a design/interaction reference review, not an asset download or a measured performance audit. No Delta-owned code, fonts, images, logo, video, or Rive files were copied.
- The live site is the source of truth for content structure. Technology and payload figures below are retained only as third-party/user-supplied reference claims, not verified measurements from this inspection.

## What the current site does well

### 1. It opens with a sequence of stories, not a generic hero

The homepage uses three numbered story panels: Delta's coffee operation, the Portuguese landscape, and everyday people/places. The imagery moves from production to place to human experience. This gives the brand several points of entry without turning the hero into a conventional product grid.

### 2. It makes heritage tangible

The brand history connects Delta to Campo Maior and unfolds as a dated, chaptered story. Archival photography, people and place make the origin claim feel specific and lived-in. The separate History page extends the timeline through 2026.

### 3. It turns process into a visual journey

The Coffee Cycle is organised as **Origins → Roast → Blend → Tasting**. The outlined process labels and changing visual treatment make a sequence understandable before the visitor reads every detail. The important device is the repeated step language and continuity between stages, not the coffee subject matter.

### 4. It connects editorial content to experiences

The magazine/editorial layer gives the brand a human voice through people, places, memories and interviews. The Coffee Science Centre, Barista Academy and image-led quiz extend the experience beyond browsing a product catalogue. The quiz is a short guided interaction that maps answers to a coffee profile.

### 5. It balances navigation depth with a compact top-level menu

The primary navigation presents broad content categories, while deeper story pages hold the detailed content. This keeps the opening experience relatively focused despite the volume of brand material.

## Concrete Twiggy adaptations

### Marketing route narrative

Use a single guided product story:

**Discover → Select → Cart → Preview → Confirm → Track**

Each stage should have a visible number/label and a short verb-led explanation. The section progression should communicate continuity: the user's request becomes a chosen dish, then a reviewable cart, then a confirmed order and a trackable outcome.

### Hero composition

- Use one clear editorial promise: **“Order food from any AI assistant.”**
- Pair the headline with a real product visual that belongs to Twiggy (food/menu/cart), not an imitation coffee or lifestyle shot.
- Keep one primary CTA (**Open Genie**) and one secondary CTA (**Connect MCP**).
- Let the first view explain the outcome; move technical proof and feature detail into the next sections.

### Process section

- Reuse the rhythm of outlined, numbered process capsules.
- Keep capsule labels short and consistent: Search, Select, Cart, Preview, Confirm, Track.
- Connect capsules with a restrained line or progress trace. The active step should change only when the real UI state changes.
- On small screens, wrap the capsules or make them horizontally scrollable with a visible overflow cue; do not shrink text to unreadable sizes.

### Editorial trust layer

Translate Delta's use of people, place and craft into Twiggy's own proof:
- show what a real assistant request becomes;
- explain how allergies, dietary preferences and budgets are enforced;
- show a safe refusal and explicit user choice rather than a fabricated success story;
- use a concise technical/editorial section to explain MCP and supported assistant clients.

### Visual direction and token mapping

The design reference uses a warm editorial surface, strong dark typography and limited action accents. For Twiggy, the user's locked tokens remain authoritative:
- Delta's warm cream is a *mood reference* for `--tw-cream` / `--tw-paper`.
- Its bold red role maps conceptually to Twiggy's `--tw-action`, not to a copied red hex.
- Its yellow role maps conceptually to `--tw-saffron`.
- The Twiggy palette remains its own espresso/cocoa/cream/action/saffron/basil system. No Delta colour values should appear in Twiggy components.

## Motion and loading principles

1. Keep the loading state branded but short. Show actual readiness, not an arbitrary animation pretending to represent network progress.
2. Reveal the marketing hero with a deliberate mask/clip transition, but keep the headline/poster in the first paint so LCP is not dependent on video.
3. Gate ambient movement by viewport visibility and pause it offscreen.
4. Respect `prefers-reduced-motion`, Save-Data and failed media immediately; use a poster/static composition as the default fallback.
5. Use Motion plus CSS/SVG for lightweight stateful illustration. Keep product state transitions in the actual interface, never only in a decorative animation.
6. Preserve a skip/timeout path. A preloader must never trap a visitor or delay the ordering app.

## Do not copy

- **Do not copy Delta's brand assets:** logo, wordmark, photography, videos, proprietary typefaces, or exact composition.
- **Do not copy the coffee-specific content structure verbatim:** adapt the editorial principle to food ordering and assistant orchestration.
- **Do not migrate Twiggy to Nuxt/Sanity** solely because those technologies were cited in an older reference note. The stack in this repo remains the authority.
- **Do not add GSAP** while Twiggy is staying on Motion, unless a measured requirement cannot be met by the existing stack.
- **Do not add Rive** unless an actual licensed/owned `.riv` asset and a clear state need exist.
- **Do not copy the reported ~18 MB mobile payload or ~13.8 MB video.** Those figures were supplied as external reference claims and were not measured in this session. Twiggy's hero/preloader media budget is at most 3 MB combined, with the poster at most 300 KB.
- Do not let the preloader appear on /genie, /orders, /login, /mcp or API routes.

## Reference links

- Live homepage: https://deltacafes.com/en
- Coffee Cycle: https://deltacafes.com/en/coffee-cycle (route may vary with the site's current navigation)
- History: https://deltacafes.com/en/history (route may vary with the site's current navigation)
- The site navigation and link targets should be rechecked immediately before a public citation or implementation handoff; these are live pages and can change.

## Decision

Borrow Delta's **story sequencing, human/editorial tone, and process clarity**. Implement Twiggy's own food/assistant narrative with the existing stack, locked tokens, accessible DOM controls and strict performance budgets. The current task's §6 preloader/hero remains gated until provider, benchmark and dataset work is green and the Hinglish bonus is verified live; no preloader/hero implementation is authorized before that gate.
