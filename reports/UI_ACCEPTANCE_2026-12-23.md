# Local browser E2E — 23 December 2026

## Scope and environment
- Local optimized Next.js production build, connected to the configured Neon branch.
- Browser: Playwright 1.66.1 / Chromium.
- App: http://localhost:3000
- Synthetic user email: e2e-1798034243860@example.test
- Password intentionally omitted from evidence.
- Build: passed. `next start` served the optimized app; Next emitted a warning because the project uses standalone output, although the server started and served routes.

## Browser transcript / HTTP evidence

| Step | Browser evidence |
|---|---|
| Signup initial render | `/signup` HTTP 200. The automated navigation had completed hydration before the first button-state observation, so this run does not independently prove the pre-hydration disabled state. |
| Signup POST | `POST /api/auth/signup` returned 201; redirected to `/onboarding`. |
| Session cookie | `twiggy_session` present and HttpOnly. |
| Onboarding | `PATCH /api/profile` returned 200; redirected to `/genie`. |
| Logout | `POST /api/auth/logout` returned 200. |
| Login | `POST /api/auth/login` returned 200; redirected to `/genie`. |
| Chat session | `POST /api/chat/session` returned 200 and a conversation ID. |
| Genie page | `/genie` rendered; chat composer visible. |
| Browser errors | Zero console errors and zero page errors. |

## Neon evidence before cleanup

- User ID: `e4a829e3-69b4-40e5-a068-eb67278f7d14`
- Profile: Hyderabad, veg, allergens `[peanuts]`, default budget ₹500.
- Session rows: 1.
- Conversation rows: 3 (one from the page flow and two explicit session-creation calls).
- All three conversations remained `IDLE`; zero messages, zero cart rows, zero orders.
- The session had a future expiry and the cookie was HttpOnly.
- The signup and onboarding DB writes are confirmed. No order flow is claimed.

## Cleanup
The synthetic user was deleted after capturing the evidence. Cascading cleanup removed its profile, session, conversations and dependent rows. Seed data was not modified.

## Result
**PASS:** local signup, profile onboarding, logout, login, session creation, authenticated Genie rendering, session cookie and corresponding Neon user/profile/session/conversation rows.

**NOT TESTED:** controlled pre-hydration state, chat model/tool turn, cart, preview, high-value first-yes/reconfirm/decline, second-yes placement, track/cancel and full Hinglish acceptance. The current browser run is authentication E2E only, not the full commerce acceptance required for release.

## 23 Dec cart synchronization follow-up

CartPanel source audit found that it fetched `/api/cart` only on mount/focus and did not subscribe to completed chat tool results. Non-2xx responses were silently ignored. The panel now listens for completed cart-related tool/data parts, applies cart-shaped tool output immediately, and revalidates the authenticated `/api/cart` endpoint. It has explicit loading/error/retry handling. The GET route now returns structured errors and `Cache-Control: no-store`.

Static checks after the fix: optimized build PASS, typecheck PASS, lint PASS, existing tests 42/42 PASS. No new route-level test has been added.

Post-fix Playwright attempt reached signup/profile (201/200) but Groq GPT-OSS 120B returned `LLM_QUOTA_EXCEEDED` before tool execution. The same HttpOnly `twiggy_session` cookie was observed on `/api/chat` and `/api/cart` requests (matching fingerprint `6bef4e210a88`; raw token omitted). GET `/api/cart` returned the correct empty-cart response because no `add_to_cart` tool executed in that attempt. This does not verify the post-fix cart mutation path.

Scenario A remains NOT PASSED; post-fix tool-result-to-panel synchronization, preview, confirmation, order, tracking and cancellation remain unverified. Scenarios B and C were NOT RUN. The synthetic account was deleted; Neon query confirmed zero remaining `commerce-low-*` test users.

PR #4 remains draft. No commit/push, merge, production configuration/deploy, or submission was performed.
## 23 Dec focused cart diagnostic capture

Artifact bundle: `reports/diagnostics/cart-2026-12-23T14-34-19-704Z/` (screenshots, redacted network.jsonl, console.log, DOM, client-shape, identity, Neon SQL result, and analysis.md).

Fresh synthetic account signup/login succeeded; chat POST returned HTTP 200 but the Groq GPT-OSS 120B SSE stream emitted `Genie's model provider quota is unavailable` before any tool call. No add_to_cart ran and Neon had no active cart. Cart GET before chat and after reload both returned HTTP 200 with the expected `{cart:{...,items:[]},effective_constraints,is_orderable}` shape. No GET was triggered after chat completion because no cart tool/data part was emitted. The same `twiggy_session` cookie was present on chat and cart requests; both handlers use `getSessionUser()`. One 401 console error came from the harness logging out while the Genie page remained mounted, before JSON login; actual post-login chat session and chat requests returned 200.

Source-level root-cause evidence from the earlier pre-fix reproduction remains the missing chat-tool invalidation: CartPanel previously refreshed only on mount/focus. Local implementation now listens for `twiggy:cart-updated` and revalidates the API (`cart-panel.tsx` 54–68; `genie-chat.tsx` 78–93). This diagnostic could not verify the event payload or D1731 response because quota prevented a tool result. The D1731-present-but-panel-empty state and reload symptom therefore remain NOT REPRODUCED / NOT ACCEPTED in this capture.

Additional harness correction: onboarding loads profile asynchronously; the harness saved before hydration, resetting peanuts to an empty list. Neon confirmed Hyderabad/veg/budget 500 but `allergens=[]`. Future E2E must wait for profile hydration and assert the saved allergen list before chatting.

Diagnostic user was deleted after reading all artifacts; Neon verified zero remaining user/session/conversation/cart rows. No application source was changed during this diagnostic step.
## 23 Dec quota-free cart/session regression — PASS

The new database-backed integration test calls the real `/mcp` endpoint with a short-lived bearer token and executes `add_to_cart` without an LLM request. It then reads `GET /api/cart` using the same user's `twiggy_session` cookie and verifies the returned dish ID, quantity and unit price. A second synthetic user's valid session cookie returns an empty cart. The focused test passed, and the normal `npm test` suite passed **43/43** (0 failed, 0 skipped). This proves MCP-to-session cart persistence and cross-user isolation; it does not prove chat-stream event dispatch, live CartPanel refresh, or reload-with-items persistence. Those remain pending one successful provider-backed browser turn.

## 23 Dec successful Groq tool execution — CartPanel regression still FAILS

Artifact bundle: `reports/diagnostics/cart-success-2026-12-23T15-33-35-935Z/`.

The corrected onboarding harness passed: signup HTTP 201, profile PATCH 200, and persisted profile Hyderabad / veg / allergens `[peanuts]` / default budget ₹500. Groq GPT-OSS 120B completed the chat turn and the assistant reported D1731 (Sprouts Chaat Special) added. The authenticated `GET /api/cart` returned D1731 ×1 at ₹270, and Neon independently showed the active cart row with the same dish, quantity and unit price. Chat and cart requests carried the same `twiggy_session` fingerprint. Browser console/page errors: zero.

**Client proof failed:** the CartPanel DOM still showed 0 items / ₹0 and Preview remained disabled. The harness timed out waiting for D1731 in the panel. Thus Scenario A is NOT PASSED; preview, confirmation, order placement, tracking and cancellation were not reached. The synthetic user was deleted by the runner after evidence capture.

Source-level diagnosis: dynamic MCP tool parts were eligible for invalidation before their `state` reached `output-available`; the early part could consume the deduplication key while the cart was still empty, suppressing the completed result. The follow-up client change now requires completion for every cart-tool part and keys deduplication by `toolCallId`. Four quota-free unit tests cover dynamic/static completion gating, non-cart tools and stable keys. This follow-up has not yet passed a successful provider-backed UI rerun.

A second Groq run on the rebuilt bundle failed with `LLM_QUOTA_EXCEEDED` on model step 1 after `search_restaurants` had already executed in step 0. No `add_to_cart` ran in that second attempt. Because the quota error followed a tool call, the conditional Gemini retry was not taken. No aggressive retries were made.

Scenarios B and C remain NOT RUN. Groq 120B remains primary, automatic fallback remains disabled, `maxDuration=90`, and the evaluation score remains 11/25.
