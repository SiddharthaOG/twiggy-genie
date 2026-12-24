# Twiggy Genie — Frontend Visual Research

Date: 24 December 2026

## Creative direction

**A calm, tactile food concierge that takes every rule as seriously as the recipe.**

The references should not be blended into a single imitation. Their useful common thread is deliberate sequencing: each section reveals one idea, proves it, then hands the visitor to the next. Twiggy should feel warm and food-led, while its product promises remain concrete and verifiable.

Keep the existing cream-paper / espresso / ember / saffron / basil palette and Fraunces + Inter typography. Add quiet grain, layered plate-like geometry, fine rules, soft shadows and measured motion. Do not ship reference logos, fonts, videos, photos or code.

## Reference inventory

| Reference | Motion / storytelling inventory | Typography and visual character | Twiggy adaptation |
|---|---|---|---|
| [Polpharma Biologics](https://www.polpharmabiologics.com/) | A long-form quality narrative: engineering claim → lifecycle stages → trust pillars → capabilities → proof. The live page presents concrete standards and delivery scope rather than relying on a feature grid. Third-party implementation catalogues describe Webflow, GSAP, Lenis, Swiper, Barba and Unicorn Studio; this is an implementation clue, not a requirement. | Editorial serif headlines, restrained sans-serif copy, pale backgrounds, teal / glass-like spatial forms and high-contrast chapter bands. | The primary reference for Twiggy's trust story: diet and allergen verification, budget boundaries, preview, single-use confirmation, explicit second acknowledgement, tracking and persistence. Turn these into a clear process with evidence—not generic “AI-powered” claims. |
| [Delta Cafés](https://deltacafes.com/en) | Chaptered brand journey: coffee identity, origins, culture and product ranges. Its homepage uses discrete story panels and visual transitions to move from identity into origin and craft. | Rich brand palette, full-bleed imagery, bold typography and an expressive cultural voice. | Use the same sequence for food discovery: ingredients → dish selection → basket → preview → consent → delivery. Keep assets procedural/lightweight; do not reproduce Delta's media-heavy experience. |
| [Santioni Spirits](https://santionispirits.com/) | The supplied reference points to scroll-act storytelling and a full-screen WebGL scene. The public text endpoint requires JavaScript, so implementation details could not be independently inspected in this pass. | Cinematic contrast and strong art direction, with each scroll act acting as a new scene. | Borrow the act structure, not the custom engine: one hero scene, then a few controlled narrative sections. No full-screen WebGL in the transactional chat. |
| [Monument TV](https://monument.tv/) | A visually led production-company site. Its public case study describes seamless, connected scroll and transition behavior across the experience. | Large, direct headlines and immersive brand expression. | Use cinematic pacing for the landing hero and chapter transitions, but keep product copy, CTAs and order actions readable and immediate. |
| [Casa Momo](https://www.casamomo.at/) | Calm, custom animation that lets each space breathe; its design/development case study explicitly describes animations intended to convey atmosphere without breaking the minimalist rhythm. | Quiet minimalism, warm natural tones, generous whitespace and restrained typography. | Use as the spacing and rhythm reference for onboarding, chat, order cards and empty states. Motion should clarify state changes, not compete with text. |
| [Surya Aditya](https://surya-aditya.com/) | A custom creative-technology portfolio that foregrounds how a site can feel. The public page is content-light and experience-led; its internal stack was not independently confirmed here. | Minimal navigation, oversized type and bespoke motion craft. | Prefer small, purpose-built interactions over adding dependencies. Use CSS/SVG geometry for ambient motion. |
| [twks](https://twks.ch/en) | Playful editorial direction, imagery and a chat-shaped contact surface with current opening-hours context visible in the page. | More playful, modular and lively than Casa Momo. | Use only where helpful: active tool traces, live order status, suggested prompts and small status chips. Keep the core product composed. |

## DFR local quality bar — read-only inspection

Verified local project path: $HOME/Downloads/DigitalFittingRoom (Windows: C:\Users\Sidha\Downloads\DigitalFittingRoom). The project has a separate frontend application with React Three Fiber / Drei / Three dependencies already installed. The repository is treated as read-only for this work.

Patterns worth reusing conceptually:
- one well-owned 3D scene rather than multiple competing canvases;
- visible progress states tied to actual work, not an arbitrary timer;
- reduced-motion and mobile fallbacks;
- loading boundaries that keep the interface interactive;
- restrained interaction choreography and a performance budget.

Do not copy DFR assets or modify that repository. No Twiggy dependency on R3F is required for the first visual pass.

## Twiggy visual system and page plan

### Landing narrative
1. Hero: “Order food from any AI assistant.” Explain the promise immediately.
2. Problem: missed allergens, silent substitutions and rushed checkout.
3. Process: Discover → Choose → Basket → Preview → Confirm → Track.
4. Quality: server-authored checks, budget/availability, explicit consent and persistence.
5. Proof: eight typed MCP tools; Neon-backed state; latest measured evaluation shown honestly as 11/25.
6. Connect: Claude, Cursor and MCP Inspector, with /mcp as the entry point.
7. Final CTA: Meet Genie.

### Motion inventory
- First-visit landing reveal only; readiness-aware, capped at 2.5 seconds, skipped under prefers-reduced-motion.
- Scroll-triggered reveal for chapter sections, with viewport gating and one-shot playback.
- Gentle procedural plate/orbit ambience and steam-like lines; no external video or hotlinked media.
- Keep state motion in chat small: chips, tool status, cart changes, confirmation and order lifecycle.
- Native route transitions are a later progressive enhancement; do not risk App Router/auth/order state in the first pass.

### /genie priorities
- Give the chat a focused stage and improve surface hierarchy.
- Replace the heavy black user bubble with a warm, tactile ink-on-paper surface.
- Keep the sticky basket, language control, confirmation card and order card intact.
- Preserve the existing mobile flow before attempting a bottom-sheet cart; do not hide cart actions behind motion.

### Performance / accessibility guardrails
- No autoplay sound.
- LCP must remain text/poster, never a video.
- Do not hotlink imagery; use only locally owned or licensed material.
- Avoid the 18 MB media footprint of the heavier reference experience.
- All scroll/hero motion must respect prefers-reduced-motion.
- No 3D engine in the transactional message list.
- Keep keyboard focus visible, controls labeled, and status updates announced.
