# Release Precheck ? 23 December 2026

## Current baseline

- Branch: feat/llm-providers. Baseline before this precheck: a68f79c0089bb4a72e09670849f6aea2181f2126.
- The user-provided checkpoint 91b85be is stale; the branch had advanced beyond it. All work in this report is on the actual current branch and no merge has occurred.
- Latest READY preview before this precheck patch: dpl_A1MQ5jvB6ehAnzApT69Vy1eKLiin, commit a68f79c, region sin1.

## ?0.1 Gemini Hydrogen thinking configuration

- The old application option was providerOptions.google.thinkingConfig.thinkingLevel = minimal using @ai-sdk/google@4.0.148.
- Actual gemini-4-hydrogen call failed with HTTP 400: Thinking level MINIMAL is not supported for this model.
- Google's Hydrogen guide lists LOW, MEDIUM, HIGH (default), and XHIGH; MINIMAL and thinking_budget are rejected. Lowest supported level is LOW.
- Patched application to providerOptions.google.thinkingConfig.thinkingLevel = low.
- Actual short prompt check succeeded; the captured request body contained thinkingConfig: { thinkingLevel: low }.
- Short prompt: Reply with only the number 8. What is 3 + 5? ? output 8, elapsed 3,289ms, 50 input tokens, 42 output tokens, 92 total. The SDK did not expose a separate reasoning-token count.
- This short prompt is not a comparable workload to prior full application runs (38.1s: 14,905 input + 1,369 output; 42.02s: 8,222 input + 588 output). It confirms wire-level LOW and successful generation, but does not prove a reasoning-token reduction or provide p50/p95.

## ?0.2 Neon region

- Neon project orange-dew-34131181, branch br-wispy-heart-biumdt0d: aws-ap-southeast-1, proxy host c-5.ap-southeast-1.aws.neon.tech.
- Vercel function region: sin1 (Singapore). Regions are co-located. No migration required.

## ?0.3 External MCP surface

- On the latest protected preview, temporary share access was used to open the preview, obtain its auth cookie, then POST /api/eval/token with a test profile.
- POST /api/eval/token returned HTTP 200.
- Authenticated MCP client sent initialize + tools/list; exactly eight tools were returned: add_to_cart, cancel_order, get_menu, place_order, preview_order, search_restaurants, track_order, view_cart.
- Confirmed view_cart, place_order, and cancel_order all present. Genie's code still removes view_cart and place_order from its model-visible tools, leaving six.
- The temporary eval user was deleted after the check.

## ?0.4 High-value confirmation transaction sanity

- Ran the application locally against the configured Neon branch with real HTTP/API/MCP calls, no LLM generation required for the pending-confirmation actions.
- Positive flow: cart total ?2,470; first yes retained AWAITING_HIGH_VALUE and no order; second yes created one order; track_order returned PLACED; cancel_order returned CANCELLED. Database confirmation row had reconfirm_prompted_at IS NOT NULL and used_at IS NOT NULL.
- Negative flow: first placement attempt returned BUDGET_RECONFIRM_REQUIRED; typed no returned state IDLE, retained the ?2,470 cart, and created no order. Database row had reconfirm_prompted_at IS NOT NULL and used_at IS NULL.
- Both test accounts were deleted after assertions. No restaurant or dish dataset rows were touched.

## Latency deadline

The stated hard stop was 23 December noon IST. This precheck was performed after that deadline. No further latency tuning or ?1 three-trial benchmark was started. Proceed to ?2 evaluation, and document any quota-limited subset without extrapolation.
