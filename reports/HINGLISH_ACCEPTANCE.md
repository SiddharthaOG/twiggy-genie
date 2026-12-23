# Hinglish UI Acceptance — 23 December 2026

## Result: NOT PASSED / INCOMPLETE

A complete Hinglish acceptance was not completed on the latest protected Vercel preview. This report records the partial evidence and the reason for deferral. It does not claim that an order was placed, tracked or cancelled in a successful end-to-end UI run.

## Local UI evidence

A local browser session used a Hyderabad / vegetarian / peanuts-excluded profile with ₹500 default budget. The compact browser snapshot is preserved in reports-hinglish-compact.json.

Recorded user/assistant excerpts:
- User: “Hyderabad mein peanuts-free vegetarian options ₹500 ke andar batao.”
- User: “Spice Kitchen 16 ka Veg Thali (Coastal) (Large), dish D0380, ke allergens aur menu detail batao.”
- Assistant described D0380 as vegetarian, dairy allergen only, no peanuts.
- User requested exactly five portions of D0380 and an order preview.
- The server showed an authoritative ₹2,470 preview requiring OVER_DEFAULT_BUDGET and ABOVE_2000.
- User then typed “nahi”; the server returned a decline response, preserved the cart and did not place an order.

This only exercised preview followed by immediate decline. There was no preceding “haan” that attempted placement and recorded the high-value reconfirm prompt. A later “haan” in the same transcript was sent after the decline had already returned the conversation to IDLE; it was not a pending confirmation. The relevant confirmation row had reconfirm_prompted_at = NULL and used_at = NULL, as expected for a decline before any placement attempt. The local test account still has its synthetic ₹2,470 cart and zero orders; it was not deleted.

No tracking or cancellation was performed in that local Hinglish session.

## Protected preview UI attempt

- Latest protected preview deployment was READY in sin1.
- The first signup form automation ran before React hydration and triggered a native GET navigation rather than the intended POST. A Neon lookup confirmed that no account was created.
- A second attempt waited for React event handlers to hydrate. The signup form remained in “One moment…” and did not reach onboarding. A second Neon lookup also returned no account.
- The UI flow was stopped rather than treating the pending form as successful.
- No preview UI chat, cart, preview, confirmation, tracking or cancellation is claimed as passed.

The separate preview eval-token/MCP proof is documented in reports/RELEASE_PRECHECK_2026-12-23.md: eval token HTTP 200, tools/list exactly eight tools, and search_restaurants returned four restaurants with 16 compatible menu-preview candidates. That MCP proof does not substitute for this UI acceptance.

## Parser assessment

The current parser explicitly recognizes whole-message Latin-script “haan” and “nahi”. The transcript above does not demonstrate an affirmative-parser defect; it simply did not send “haan” while AWAITING_HIGH_VALUE. A valid follow-up must assert:
1. First “haan” while AWAITING_HIGH_VALUE records reconfirm_prompted_at and leaves used_at NULL.
2. “Nahi” resets the conversation to IDLE, preserves the cart, creates no order and leaves used_at NULL.
3. A separate approved order can then be created, tracked and cancelled through the actual UI.

## Required next action

Investigate the protected-preview signup/hydration stall. Once a real authenticated preview browser session is established, complete the sequence above and verify conversations, confirmations, carts and orders in Neon. Until then, Hinglish acceptance remains NOT PASSED / INCOMPLETE.


## 23 Dec local browser E2E addendum

An authenticated Playwright run against the local production build verified signup, profile creation, logout, login, a new chat session and Genie page rendering. The synthetic profile was Hyderabad / vegetarian / peanuts excluded / ₹500 default budget. Neon confirmed the user, profile, one session and three IDLE conversations. The synthetic user and its dependent records were deleted after evidence capture.

This is **not** a Hinglish conversation acceptance. No model turn, cart mutation, preview, high-value acknowledgement, decline, order placement, tracking or cancellation was executed in this browser run. The previous partial Hinglish transcript remains partial and is not promoted to PASS. Full Hinglish UI acceptance remains BLOCKED/PENDING the commerce browser run.

## 23 Dec commerce follow-up — NOT PASSED

Cart synchronization fix was implemented in the local branch, but the post-fix browser run could not complete the Hinglish chat because Groq GPT-OSS 120B returned `LLM_QUOTA_EXCEEDED` before model output or tool execution. The authenticated GET `/api/cart` returned an empty cart in that attempt; no successful add-to-cart is inferred from it.

Scenario A (low-value) remains UNVERIFIED after the fix: cart panel refresh, preview, order placement, tracking and cancellation were not proven in the final post-fix run. Scenarios B and C (high-value first-yes/reconfirm/decline and second-yes placement) were NOT RUN. No confirmation/order/cancel success is claimed.

All synthetic `commerce-low-*` users created during the post-fix attempts were deleted; Neon confirmed zero remain. Retry only after the Groq quota recovers. This addendum does not promote Hinglish acceptance to PASS.
## 23 Dec focused diagnostic — provider blocked

Redacted Playwright diagnostic artifacts: `reports/diagnostics/cart-2026-12-23T14-34-19-704Z/`.

Groq GPT-OSS 120B returned the SSE quota error before tool execution. No `add_to_cart` or cart data part was emitted, so this run cannot validate the Hinglish tool-result path or the D1731 cart-panel refresh. GET `/api/cart` returned HTTP 200 with an empty cart both before chat and after reload; Neon also had no active cart for this synthetic user. The same session cookie was present on chat/cart requests.

Scenario A/B/C remain NOT RUN / NOT PASSED. The test harness also saved onboarding before its async profile GET hydrated, resulting in `allergens=[]`; future runs must wait for peanuts to be present in the loaded profile before saving. Synthetic account and dependent rows were deleted after artifact inspection. Do not treat this as Hinglish acceptance.
## 23 Dec quota-free cart/session regression — PASS (not Hinglish UI acceptance)

A quota-free integration test called the authenticated MCP `add_to_cart` tool with a bearer token, then verified the same dish, quantity and price through `GET /api/cart` using the matching browser session cookie. A second user's session saw an empty cart. The focused test passed and the full `npm test` suite passed **43/43** (0 failed, 0 skipped). This proves server-side cart/session consistency and user isolation only. It does not exercise a Hinglish model turn, chat tool-result event, CartPanel refresh, preview, high-value reconfirmation/decline, order placement, tracking or cancellation. Hinglish UI acceptance remains NOT PASSED / INCOMPLETE pending provider-backed Playwright execution.

## 23 Dec Groq cart attempt — NOT PASSED

The onboarding hydration correction worked and Neon confirmed Hyderabad / veg / peanuts / ₹500. A Groq GPT-OSS 120B chat turn added D1731 ×1 at ₹270 in Neon, and the same session cookie returned that cart through `GET /api/cart`. However, the CartPanel continued to display 0 items and ₹0. The browser assertion timed out before reload or checkout. No preview, confirmation, order, tracking or cancellation is claimed.

The client source was corrected to ignore dynamic cart-tool parts until `output-available` and to deduplicate using the tool call ID. Unit coverage has been added, but a successful provider-backed browser proof of the corrected event path is still pending. A subsequent Groq attempt hit `LLM_QUOTA_EXCEEDED` at model step 1 after the restaurant-search tool; no cart addition occurred in that attempt. No Gemini retry was made because the quota failure followed a tool invocation.

Hinglish acceptance remains NOT PASSED / INCOMPLETE. Scenarios B and C were not run, and no high-value acknowledgement or order lifecycle is inferred.
