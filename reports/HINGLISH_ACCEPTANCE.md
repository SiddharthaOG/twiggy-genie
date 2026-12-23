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
