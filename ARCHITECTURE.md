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
