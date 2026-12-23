# Architecture

## System overview

```mermaid
flowchart LR
  B[Browser] --> C["/api/chat"]
  C -->|"MCP client: model gets 7 tools; server retains place_order"| M["/mcp"]
  X[External MCP client] --> M
  M --> S[Commerce services and policy engine]
  S --> D[(Neon PostgreSQL)]
  B --> R["/api/* REST"]
  R --> S
  T["/api/eval/token"] --> S
```

## Frozen invariants

- One Next.js App Router deployment on Vercel, Node runtime.
- Genie calls the same MCP endpoint as external clients using `@ai-sdk/mcp`.
- Genie model receives seven tools; `place_order` is removed and invoked by server code after structured user confirmation.
- All business state is persisted in Postgres. No Redis, workers, cron, or in-memory business state.
- Every MCP call is bearer-authenticated and user-scoped.
- Confirmation is single-use, time-limited, cart-snapshot-bound and consumed atomically with order creation.
- Restaurant/dish descriptions are untrusted and never enter MCP tool output or model context.

## ETA

Travel minutes = `ceil(distance_km / 20 * 60)`. ETA = selected dish prep minutes + travel minutes. User coordinates are initialized to the mean restaurant coordinates for the profile city.

## Order lifecycle

Status is derived from `placed_at` and `cancelled_at` using configurable thresholds: PLACED (0s), ACCEPTED (30s), PREPARING (60s), OUT_FOR_DELIVERY (180s), DELIVERED (300s). Cancellation is allowed only before OUT_FOR_DELIVERY.

## Budget acknowledgements

An explicit order max_total is a hard limit. Exceeding it returns `BUDGET_EXCEEDED`. Exceeding the profile default without an explicit order cap requires `OVER_DEFAULT_BUDGET`; totals above ₹2,000 require `ABOVE_2000`. First placement attempt returns `BUDGET_RECONFIRM_REQUIRED` and records the prompt. A subsequent explicit confirmation is required. High-value acknowledgement never overrides an explicit budget.


- Gemini 4 Hydrogen uses providerOptions.google.thinkingConfig.thinkingLevel = "low" (installed @ai-sdk/google 4.0.148). The live API rejects minimal for Hydrogen; the documented supported levels are low, medium, high (default) and xhigh. The live precheck confirmed the request body carries LOW and a short generation succeeds; the provider SDK did not surface a separate reasoning-token count. Groq GPT-OSS 120B remains at reasoningEffort = "low": the installed Groq SDK exposes "none", but its model catalogue marks GPT-OSS 120B reasoning as "always", so "none" maps to the lowest effort rather than disabling reasoning; no supported lower-than-low/off setting exists for this model.

## Database connection resilience

- The application uses the interactive postgres driver through Drizzle (src/server/db/client.ts). There are no neon-http imports in application or evaluation source.
- Confirmation creation/consumption, place_order, cart mutations, and evaluation writes remain on the interactive driver. No stateless HTTP driver is used for transaction-sensitive or evaluation-write paths.
- The agent loop retries only read-only database operations for transient connection/socket errors (EACCES, ECONNRESET, ECONNREFUSED, ETIMEDOUT, EPIPE, and PostgreSQL connection shutdown codes), with at most three attempts and 100/200ms backoff. Mutations and confirmation/order transactions are deliberately not retried to avoid duplicate side effects.
- Profile, conversation constraints/state, and active cart are fetched concurrently before the first model call. The active cart snapshot is supplied as server-authored context; view_cart remains registered on /mcp for external clients but is omitted from Genie's model-visible toolset.

## Transactions

Use the `postgres` driver with Drizzle interactive transactions for row locks and atomic confirmation consumption. `neon-http` is not used for this flow because it cannot provide the required interactive row-locking transaction contract.

## Dataset

See `src/server/db/dataset-map.ts`. Original dataset IDs are preserved. Descriptions are stored but never serialized to MCP/LLM.

## Vercel runtime and latency budget

- Hosting plan: Vercel Hobby. Project twiggy-genie is linked to SiddharthaOG/twiggy-genie. Runtime variables currently target Preview only; Vercel reports zero hidden production environment variables. An existing production-target deployment from feat/llm-providers commit c70d28a is present at twiggy-genie-siddharthaog.vercel.app (region iad1); its homepage returns HTTP 200 and unauthenticated /api/chat/session returns HTTP 401. This deployment is not the release candidate and must remain unchanged until Phase 9.
- Fluid Compute: the project update setting `resourceConfig.fluid = true` was accepted by Vercel; the project-read API does not return this field, so effective deployment verification remains pending. New Vercel projects default to Fluid Compute. Vercel's current Hobby limit with Fluid Compute is **300 seconds maximum** for Node.js functions. The platform default is also 300 seconds.
- Function region: `sin1` (Singapore), matching the Neon `ap-southeast-1` database region. Hobby allows one function region; this is set in `vercel.json` and the project setting. The successful preview deployment reports `regions: ["sin1"]`; the build itself ran in `iad1`, which is the build region, not the function region.
- /api/chat currently sets maxDuration = 90 seconds. Keep this unchanged until comparable post-optimization p95 data exists; any future value must be at least p95 × 1.5 and no more than the verified 300-second Hobby/Fluid ceiling.
- Observed successful Gemini high-value preview sample: **42.0 seconds** end-to-end (one sample only; not a statistically valid p95). This leaves 48.0 seconds / **2.14x** headroom relative to that sample, not a p95 guarantee.
- A separate current-turn allergen refusal completed in 38.1 seconds. A subsequent high-value attempt was interrupted by `LLM_QUOTA_EXCEEDED` and intermittent Neon `EACCES`; it is excluded from successful latency samples.
- Preview baseline used for the 23 Dec assessment: deployment dpl_2QoyneRx4KBZhf22WVRwqyjMMh3v from commit 7f4f5b41f8ad17d06ec46d45d5f02347405f755d reached READY in sin1; the protected preview homepage returned HTTP 200. External eval-token/MCP tools-list/search smoke passed, but full authenticated UI signup/chat/order smoke remains pending.
- The former 30-second UX target is superseded. Report measured p50/p95 and timeout headroom from comparable post-optimization trials; no defensible post-fix p95 exists yet. Latency Round 2 is timeboxed to 23 December noon IST; if improvement is not material by then, stop tuning and proceed to evaluation.



## High-value acceptance evidence

The positive and negative confirmation paths were exercised against the live application and Neon database on 22 December 2026. The positive path verified first-affirmative reconfirmation, second-affirmative order creation, confirmation consumption, order-item persistence, tracking, and cancellation. The negative path verified that declining after the first reconfirm prompt resets the conversation, preserves the active ₹2,470 cart, leaves the confirmation unused, and creates no order. Full transcript and database evidence: [reports/HIGH_VALUE_ACCEPTANCE_2026-12-22.md](reports/HIGH_VALUE_ACCEPTANCE_2026-12-22.md).

The reproducible scripts are npm run high-value:positive-smoke and npm run high-value:negative-smoke. They target the configured application/database; the positive script creates and immediately cancels a synthetic test order.
