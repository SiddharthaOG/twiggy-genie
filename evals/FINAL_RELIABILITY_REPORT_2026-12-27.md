# Twiggy Genie — Reliability, E2E and Visual Verification
**Date:** 27 December 2026
**Branch:** `fix/groq-model-tool-reliability`
**Base HEAD:** `c7eb8e47dd05b2534b4ce775edc6c65e92af9a7f`
**Environment:** Local standalone Next.js app; Preview Neon was used for MCP/cart integration. The recorded visual smoke was inadvertently pointed at Production Neon and created seven synthetic QA accounts.

## Executive verdict

The product's tested web, MCP, cart, authentication and preview-confirmation paths pass. The responsive Genie layout issue found in the visual audit has been fixed and the repeatable visual test now passes at four viewports.

**Published benchmark snapshot: 18/25 (72%) on Groq GPT-OSS 20B.** It recorded zero hard-constraint violations but three value-integrity failures (four incorrect dish-price lines and ten unverified dish mentions). The GPT-OSS 120B single-intent application smoke passed 1/1; a later full-suite attempt was blocked by provider quota before producing a valid behavioural score. We are publishing the measured 18/25 snapshot for this release and are not claiming model acceptance or 25/25.

## Changes implemented

### Data and location contract
- Added migrations `0006_canonical_peanut_allergen.sql` and `0007_profile_city_centres.sql`.
- Migration `0006` normalises legacy peanut/peanuts/groundnut values to the canonical peanut allergen.
- Production Neon has migration `0006` applied; `0007_profile_city_centres.sql` remains pending and has not been applied to Production.
- Migration `0007` updates existing profile coordinates to the six frozen city-centre coordinate pairs; it is included in source but not yet applied to Production.
- Reconciled conversation clarification persistence and migration history.
- Added contract tests for city aliases/coordinates, allergen normalisation, open-state handling, ETA and menu-preview rules.

### Search, menu and cart
- Search excludes closed restaurants; `is_open` is authoritative.
- ETA is based on the fastest dish that actually matches the request and its constraints.
- Spicy filtering uses spice level 4+; menu previews are capped and request-ranked.
- Cross-city menu discovery is distinct from orderability; cart mutations enforce serviceability.
- Hardened nullable MCP arguments and serialised tool execution.
- Added specificity-aware dish mention matching to avoid false positives from overlapping dish names.

### Agent and order safety
- Strengthened tool-backed fact rules and explicit intent handling.
- Added clear guidance for broad Jain discovery/fulfilment requests, soft preferences such as “light”, and matching a requested dish to a more specific catalogue name (e.g. Chicken Biryani → Hyderabadi Chicken Biryani).
- Server-side saved diet/allergen constraints remain authoritative.
- Preview creates a server-owned persisted confirmation; it never places an order.
- `place_order` is withheld from model control and requires explicit server-validated approval.
- Signup user/profile/session creation is atomic.
- Bounded retries apply only to read-only transient DB operations.

### Visual layout
- Fixed the Genie chat panel height to fit the available viewport.
- Allowed the conversation feed to scroll internally with `min-height: 0`.
- Kept the composer visible without pushing it below the initial viewport.
- Added repeatable `npm run test:e2e:visual` coverage for landing and Genie screens.

## Verification results

| Check | Result |
|---|---|
| TypeScript typecheck | PASS |
| Unit suite | **122 passed, 0 failed, 1 intentionally skipped** |
| ESLint | PASS — 0 errors, 1 existing unused-disable warning in `scripts/design-capture.cjs` |
| Next.js standalone production build | PASS |
| UI cart/order harness | PASS — 390×844 and 360×800 |
| Real browser auth/chat flow | PASS — signup, profile, logout, login, authenticated chat session and Genie render |
| Responsive visual smoke | **PASS — 4 viewports** |
| Preview-backed MCP/cart isolation | **PASS — 1/1** |
| Groq GPT-OSS 120B app smoke | **PASS — intent 1/1** |
| Full Groq GPT-OSS 25-intent suite | **BLOCKED by TPD quota; not a score** |

### Responsive visual evidence

The repeatable script `scripts/visual-smoke.cjs` produced screenshots under `reports/visual-smoke-2026-12-27/` and the shareable JSON report at `evals/visual-smoke-2026-12-27.json`.

| Screen | Viewport | Horizontal overflow | Composer visible | Welcome heading visible |
|---|---:|---:|---:|---:|
| Desktop | 1440×900 | No | Yes | Yes |
| Laptop | 1280×800 | No | Yes | Yes |
| Mobile | 390×844 | No | Yes | Yes |
| Small mobile | 360×800 | No | Yes | Yes |

No browser console errors, page errors, failed requests or HTTP errors were recorded.

### Browser and UI tests
- Local browser flow verified HTTP 201 signup, HTTP 200 profile save, logout, login, authenticated conversation creation and fresh Genie rendering.
- UI harness verified modal focus trapping, background inertness, scroll locking/restoration, cart quantity bounds, remove payload correctness, preview disabled for non-orderable carts, stale GET suppression, order cancellation and retry behavior, and reduced-motion usability.
- UI harness has no console errors, page errors or failed network requests.

### MCP/cart integration test
The database-backed test was rerun against the built standalone app and Preview database. It passed:
1. Two separate synthetic users and conversations.
2. Two conversation-bound MCP bearer sessions.
3. Owner MCP cart mutation and read.
4. Exact parity between MCP and cookie-authenticated cart state.
5. Cross-restaurant mutation rejection.
6. Peanut-allergen conflict rejection.
7. Persistent order preview and confirmation.
8. Preview without placing an order.
9. Second-user isolation through MCP and web cookie.

The high-value positive smoke created one synthetic Preview demo order after the required second acknowledgement, tracked it, cancelled it and deleted the synthetic account. The negative smoke verified that a premature placement is rejected and a decline creates no order. No live restaurant order or payment was made.

### Model evaluation evidence
- Published Groq GPT-OSS 20B full-run artifact (`evals/results-groq-20b-2026-12-27.json`): 18/25 (72%), zero hard-constraint violations, three value-integrity failures, four incorrect dish-price lines and ten unverified dish mentions. This is a measured snapshot, not a model-acceptance pass.
- Fresh Groq GPT-OSS 120B intent-1 application smoke: 1/1 passed, three tool calls (`search_restaurants`, `add_to_cart`, `preview_order`), no value-integrity failures and no constraint violations.
- Deterministic guard-path checks for dataset intent #11 (contextless "make it two") and #19 (egg-allergen refusal) each passed 1/1 without model calls, with no value-integrity failures or constraint violations.
- A subsequent full 25-intent run could not proceed: Groq reported TPD limit 200,000, used 199,472, requested 2,573, retry after 14m43. The run was stopped rather than filling the result file with provider-quota failures.
- The model prompt also contains the latest fixes for broad Jain discovery, soft preferences and core dish matching. The published score remains the measured 18/25 snapshot; no additional full-suite run is being claimed for this release.

## Published model status

The 18/25 benchmark is retained as the public result. Its value-integrity failures remain disclosed. This release does not claim 25/25 or model acceptance.

## Repository and deployment safety
- Changes remain local and uncommitted on `fix/groq-model-tool-reliability`.
- The earlier visual smoke created seven synthetic QA users, profiles, sessions and 14 conversations in Production Neon. Read-only checks found zero carts, confirmations or orders for those accounts. No cleanup was performed; deletion requires explicit approval.
- No Production migrations were applied.
- No live restaurant orders or payments. The one synthetic Preview demo order was cancelled and its test account deleted.
- Four existing evidence directories were preserved.
- Visual screenshots and report are saved locally for review.
