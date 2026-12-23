# High-Value Confirmation Acceptance — 22 December 2026

## Scope and method

The high-value confirmation state machine was exercised against the live Twiggy Genie application and Neon branch using real MCP tools and HTTP routes. The scenario used five portions of Veg Thali (Coastal) (Large), dish D0380, at ₹494 each: **₹2,470 total**. The account default budget was ₹500.

The model-provider attempt to complete this path was blocked by Gemini quota exhaustion before preview_order. The successful positive/negative acceptance runs below therefore verify the server-owned API/MCP and database flow, not a fresh model-generated conversation. A prior Gemini preview sample is recorded separately in evals/latency_breakdown.md.

## Positive path — PASS

1. add_to_cart stored exactly five portions.
2. preview_order returned total ₹2,470 and acknowledgements OVER_DEFAULT_BUDGET and ABOVE_2000.
3. First typed “yes” returned the server-authored message: “This order needs one more acknowledgement. Review the amount and confirm once more to place it.”
4. State remained AWAITING_HIGH_VALUE; orders remained empty.
5. Second typed “yes” returned a placed order.
6. track_order returned status PLACED, ETA 55 minutes, can_cancel=true, restaurant R016 / Spice Kitchen 16.
7. cancel_order returned CANCELLED before OUT_FOR_DELIVERY.

Database evidence:
- Confirmation: ead4f238-cf46-4736-9c20-e0b781d86b27
- reconfirm_prompted_at: 2026-12-22T15:51:46.635Z
- used_at: 2026-12-22T15:51:55.725Z
- Order: dc0fc6dc-7b1e-4a4e-8aaf-efaf21bce04f
- placed_at: 2026-12-22T15:51:55.725Z
- cancelled_at: 2026-12-22T15:52:06.314Z
- Order item: D0380, Veg Thali (Coastal) (Large), quantity 5, unit price ₹494, total ₹2,470.
- Cart status: CONVERTED; one order item; five total portions.

## Negative path — PASS

1. A separate account built the same ₹2,470 cart and preview.
2. First place_order(confirm_high_value=true) returned BUDGET_RECONFIRM_REQUIRED.
3. The user then sent “no”.
4. Chat returned HTTP 200; state returned to IDLE; pendingRequiresHighValue=false.
5. Cart remained active at ₹2,470; no order was created.

Database evidence:
- Confirmation: 08b05b82-de0f-4104-aaf2-64147b95f2bb
- reconfirm_prompted_at: 2026-12-22T15:50:36.991Z
- used_at: NULL
- Order: none
- Cart status: ACTIVE
- Order item count: 0

## Reproducible smoke scripts

- npm run high-value:positive-smoke — creates a test account, previews, sends two affirmatives, tracks and cancels the test order.
- npm run high-value:negative-smoke — creates a test account, triggers the reconfirm gate, declines, and verifies the cart is preserved with no order.

These scripts use the configured APP_URL and database. The positive script intentionally creates and immediately cancels a test order; run only against the dedicated Twiggy test database.

## Verdict

The database-backed positive and negative high-value state transitions, confirmation consumption, order-item persistence, tracking, and cancellation are verified. The direct acceptance scripts do not prove Gemini model tool-selection behavior. The fresh Gemini model path remains quota-blocked and must be rerun when provider capacity is available.
