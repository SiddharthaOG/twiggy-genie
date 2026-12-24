# Twiggy Genie â€” Product and Engineering Walkthrough

## The product in one sentence
Twiggy Genie is a policy-aware food-ordering concierge exposed through a web chat and eight typed MCP tools. It lets a person explore dishes conversationally while diet/allergen rules, budget boundaries and explicit order consent remain enforced by the server.

## Ask versus act
The assistant can discover restaurants, read menus and build a cart. Cart changes are not the same as placing an order. The user first asks for a preview; the application creates a server-side confirmation snapshot bound to the current cart and its hash. The confirmation is short-lived and single-use. The user must explicitly approve it, and high-value orders can require a second acknowledgement. The server rechecks the snapshot and policy at confirmation time. The model cannot silently treat a cart mutation as order placement.

## Confirmation IDs and order placement
The preview endpoint creates the confirmation record on the server. Its identifier represents a specific snapshot: user, cart, restaurant, items, prices, totals, required acknowledgements and expiry. The confirmation endpoint verifies pending state, expiry, ownership and cart hash, then consumes the confirmation inside the order-creation transaction. A reused or stale confirmation must not place another order. The database used_at field is durable evidence that the confirmation was consumed; an order cancelled_at field is the durable cancellation timestamp.

## Cart synchronization: failure and correction
An earlier UI failure showed that a successful add-to-cart could persist in Neon while the visible basket stayed empty. The client invalidated too early for streaming tool output. Cart synchronization now waits for a dynamic cart tool part to reach output-available, deduplicates completion by toolCallId, and dispatches the cart update so the panel refreshes without a page reload. The server cart remains the source of truth.

## Chat and order restoration
The active conversation ID is retained in local storage and the c URL query parameter. When Genie mounts, it attempts to restore that session and its persisted messages; a stale session is replaced by a fresh one. The page separately reads the authenticated order list and restores a recent order card. Tracking refreshes the order snapshot from the server; cancellation sends the authenticated DELETE request and then reloads the same snapshot. Order history and order details use server-backed records.

## Language preference
Language supports en, hinglish, hi and auto. The selector reads a local preference for immediate display, then reconciles it with the authenticated profile. Changes are persisted to the profile and mirrored to localStorage under twiggy:language. Auto follows the latest user message.

## Search, normalized inputs and constraints
Restaurant and dish search uses normalized dataset fields and city/diet/allergen values. Allergen synonyms are normalized before matching; peanut/groundnut forms map to the canonical peanut allergen. The assistant summary is not the enforcement boundary: the server derives effective constraints and checks the dish before it is allowed into the cart and again before order placement. Keep the exact dish ID in acceptance prompts so the test is deterministic.

## Time-of-day availability and fail-closed behavior
Opening hours are evaluated against the current local-time window, not an assumed constant open/closed status. If a restaurant is closed, the requested dish is unavailable; if opening-hours data is missing or cannot be interpreted safely, the system must refuse rather than infer availability. A fixed EVAL_NOW test clock is for local evaluation only; production ignores the override. Acceptance records the exact IST time, dish ID and outcome (D1444 before 23:00 IST; D1731 in its after-18:00 IST window).

## Evaluation honesty
The current documented evaluation result is 11/25. It is a measured baseline, not a claim of production perfection. One failed acceptance exposed a UI/cart synchronization gap: the add operation persisted in the database but did not update the visible basket. The correction moved invalidation to completed tool output and added tool-call deduplication and regression coverage. Browser acceptance must be reported separately from the model-intent evaluation.

## Release and safety boundaries
- main is production; dev is integration. Use feature branches and PRs, merge commits only.
- Keep MCP, eval-token, policy and confirmation transaction code protected during visual work.
- Do not claim authenticated order acceptance until browser state and server-side order records agree.
- Keep .env.local, provider keys, database URLs, bearer tokens and other secrets out of Git.

## Confirmation button request path

The preview's Confirm button calls `requestOrderConfirmation(conversationId, confirmHighValue)`, which posts to the authenticated `/api/chat/confirm` route. The browser does not send a confirmation ID. The route authenticates the session, loads the user's conversation, verifies that a pending confirmation exists and that the state is not idle, then reads the server-owned `pendingConfirmationId`. The server MCP client invokes `place_order` with that ID and the high-value acknowledgement flag. The order tool/transaction continues to enforce ownership, cart hash, expiry, policy and single-use rules.

The Playwright capture helper must take screenshots from the current page state without navigating after a preview is displayed. Reloading `/genie` clears the in-memory preview card and is not a valid way to capture that intermediate state. The acceptance script records the guarded confirmation endpoint's response and waits for a database-backed order snapshot before testing Track and Cancel.


## Production acceptance evidence - 24 December 2026

The production confirmation timeout was not an application-handler failure. The original Playwright capture helper always navigated to the requested route when taking a screenshot. After Preview appeared, the script captured `/genie` by navigating to `/genie` again, which discarded the transient React preview state before the Confirm click. The fixed helper supports a current-page screenshot mode and never navigates during the preview-to-confirm sequence.

A production acceptance order was created and cancelled on 24 December 2026:
- Order ID: `3a81b740-2039-4901-a122-0f942884d7a2`
- Restaurant: Biryani Hub 70
- Dish: D1731 Sprouts Chaat (Special), quantity 1
- Total: ₹270
- Confirmation response: HTTP 200, `placed`
- Track request: completed
- Cancel response: HTTP 200
- Neon evidence: confirmation `used_at` = `2026-12-24T13:31:00.361Z`; order `cancelled_at` = `2026-12-24T13:31:07.008Z`
- The synthetic acceptance user was deleted after evidence collection.

This is browser and database acceptance evidence, not an improvement to the model-intent evaluation. The documented evaluation remains **11/25**. The final acceptance report separately records reload, history/detail and mobile results; never infer these from the successful order transaction alone.


## Final production acceptance - 24 December 2026

The final combined capture completed against `https://twiggy-genie-lac.vercel.app` from main application commit `14f1ebc276c18557f3b60a5eda8990e409f799b3` / deployment `dpl_2nhswxonnmni4QVzSYWfmPMLPa6N` (READY, sin1). Artifacts were written to `reports/design_iteration/2026-12-24/after-4/`.

The desktop transaction was completed end-to-end:
- D1731 Sprouts Chaat (Special), Biryani Hub 70, one item, total ₹270.
- Confirm returned HTTP 200 with `status: placed`; authenticated order lookup returned HTTP 200.
- Track returned HTTP 200.
- Cancel returned HTTP 200; the badge showed `CANCELLED` and the Cancel button became disabled.
- Reload restored chat history and the cancelled order card.
- Desktop `/orders` and `/orders/[id]` both showed the cancelled order.

Neon recorded confirmation `used_at` = order `placed_at` = `2026-12-24T13:52:31.799Z`, and `cancelled_at` = `2026-12-24T13:52:33.922Z`. The profile held language `en` and allergen exclusion `peanuts`. The synthetic user was deleted after this evidence was recorded.

Mobile at 390×844:
- Composer was visible and enabled.
- Cart trigger and bottom sheet opened.
- Preview rendered; hit-testing found the Confirm button and no cart overlay was present.
- Mobile `/orders` and order detail showed the cancelled order.
- The separate composer point hit-test was inconclusive because the sampled coordinate was outside the viewport; do not report that particular overlap assertion as passed. No horizontal overflow was measured.

The final capture produced no console errors, page errors, failed requests or HTTP 5xx responses. The loader measured 2,642 ms. The measured model evaluation remains **11/25**.

### Remaining sticky-card limitation

The six chapter active states all matched 01→06, but the stage wrapper positions were `305, 112, 112, 112, 112, 42px`. The 96px padding added to the outer grid did not extend the sticky grid-row containing block, so Chapter 06 still exits its 112px offset. A correct follow-up must extend the right-hand grid item / chapter column's height, not merely the outer grid container. This was not silently marked as fixed.
