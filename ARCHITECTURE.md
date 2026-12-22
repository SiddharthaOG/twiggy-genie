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

## Transactions

Use the `postgres` driver with Drizzle interactive transactions for row locks and atomic confirmation consumption. `neon-http` is not used for this flow because it cannot provide the required interactive row-locking transaction contract.

## Dataset

See `src/server/db/dataset-map.ts`. Original dataset IDs are preserved. Descriptions are stored but never serialized to MCP/LLM.

## Vercel runtime and latency budget

- Hosting plan: Vercel Hobby. Project `twiggy-genie` is linked to `SiddharthaOG/twiggy-genie`; preview-only runtime variables are provisioned. Preview deployments remain protected by Vercel Authentication (team access). No production deployment has been created.
- Fluid Compute: the project update setting `resourceConfig.fluid = true` was accepted by Vercel; the project-read API does not return this field, so effective deployment verification remains pending. New Vercel projects default to Fluid Compute. Vercel's current Hobby limit with Fluid Compute is **300 seconds maximum** for Node.js functions. The platform default is also 300 seconds.
- Function region: `sin1` (Singapore), matching the Neon `ap-southeast-1` database region. Hobby allows one function region; this is set in `vercel.json` and the project setting. The successful preview deployment reports `regions: ["sin1"]`; the build itself ran in `iad1`, which is the build region, not the function region.
- `/api/chat` currently sets `maxDuration = 90` seconds. This replaces the provisional 180-second setting and remains below the verified Hobby/Fluid ceiling.
- Observed successful Gemini high-value preview sample: **42.0 seconds** end-to-end (one sample only; not a statistically valid p95). This leaves 48.0 seconds / **2.14x** headroom relative to that sample, not a p95 guarantee.
- A separate current-turn allergen refusal completed in 38.1 seconds. A subsequent high-value attempt was interrupted by `LLM_QUOTA_EXCEEDED` and intermittent Neon `EACCES`; it is excluded from successful latency samples.
- Preview deployment `dpl_JAU2wqGHBALqwyvg4BFy5AGgRzzt` from commit `9cc5700` reached `READY`. The homepage returned HTTP 200; the unauthenticated `/api/chat/session` endpoint returned HTTP 401 `UNAUTHORIZED`, confirming the application auth guard is active. Interactive sign-up/chat/order smoke behind Vercel Authentication remains pending.\n- The p50/p95 target remains **30 seconds or less**. Do not claim it is met until at least three comparable post-fix trials are collected; 25-intent evaluation is also pending.



## High-value acceptance evidence

The positive and negative confirmation paths were exercised against the live application and Neon database on 22 December 2026. The positive path verified first-affirmative reconfirmation, second-affirmative order creation, confirmation consumption, order-item persistence, tracking, and cancellation. The negative path verified that declining after the first reconfirm prompt resets the conversation, preserves the active ₹2,470 cart, leaves the confirmation unused, and creates no order. Full transcript and database evidence: [reports/HIGH_VALUE_ACCEPTANCE_2026-12-22.md](reports/HIGH_VALUE_ACCEPTANCE_2026-12-22.md).

The reproducible scripts are npm run high-value:positive-smoke and npm run high-value:negative-smoke. They target the configured application/database; the positive script creates and immediately cancels a synthetic test order.
