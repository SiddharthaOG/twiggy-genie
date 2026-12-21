# Twiggy Genie

Order food from any AI assistant, over MCP.

AccioJob India AI Open — Round 2 · AI Engineer / Build

## Feature status

| Feature | Implemented | Tested | Deployed | Independently verified |
|---|---|---|---|---|
| Dataset seed | Yes — parser and validation | Dataset archive inspected; DB seed pending | No | No |
| Evaluation token | Yes — fresh user + hashed bearer | Build/typecheck only; DB runtime pending | No | No |
| MCP Streamable HTTP | Yes — eight typed tools at /mcp | Build/typecheck only; Inspector pending | No | No |
| Commerce and policy engine | Yes — search/cart/order/policy services | 12 unit tests; DB integration pending | No | No |
| Genie chat | Yes — MCP-backed streaming + confirmation gate | Build/typecheck only; provider runtime pending | No | No |
| Cart and confirmation UX | Yes — live cart/preview/structured approval | Build/typecheck only; DB runtime pending | No | No |
| Order tracking | Yes — lazy lifecycle + cancel rules | Build/typecheck only; DB runtime pending | No | No |
| Evals (25+ intents) | Yes — reproducible runner | Not run; live app and credentials required | No | No |

## Requirements

- Node.js 20.9+ (local workstation has Node 26.14.0).
- Neon PostgreSQL.
- OpenAI API key for the initial AI provider adapter.
- `/api/chat` uses a Postgres-backed per-user fixed-window limit (default 12 requests/minute) and a 900-token output cap. Set a provider-side spend limit in the OpenAI account before public launch.

## Setup

1. Copy `.env.example` to `.env.local` and fill in `DATABASE_URL`, `APP_URL`, and `OPENAI_API_KEY`.
2. Install dependencies: `npm install`.
3. Generate and apply schema: `npm run db:generate`, then `npm run db:migrate`.
4. Seed: `npm run db:seed`.
5. Start: `npm run dev`.

The 87,361-byte dataset archive is included at `data/twiggy_genie_v1.zip` because it is below 5 MB.

## Local verification

The current workstation checks have passed:

- `npm run typecheck`
- `npm run lint`
- `npm test` — 12 unit tests
- `npm run build`

These checks do not claim that Neon, OpenAI, the deployed MCP endpoint, or MCP Inspector have been integration-tested. Those require valid runtime credentials and a deployed/reachable application.

## Evaluation token

POST `/api/eval/token` with JSON `{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}`. The response is an opaque bearer token for `/mcp`. Each call provisions a fresh evaluation user.

## MCP contract

Endpoint: `/mcp` (Streamable HTTP). Required tools:
`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

## Scripts

- `npm run lint`
- `npm run typecheck`
- `npm run db:generate`
- `npm run db:migrate`
- `npm run db:seed`
- `npm run eval`

## AI usage log

Before submission, record models/tools used, generated code reviewed, corrections made, and evaluation failures/fixes.

## Frontend handoff

Frontend lives under `app/`, `components/`, and `lib/client/`. Frontend branches/PRs must include `frontend-handoff` in their description.
