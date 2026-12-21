# Twiggy Genie

**A dining concierge built around MCP.** Genie turns a natural-language food request into restaurant discovery, compliant dish selection, a reviewable cart, and an explicitly approved order. The application combines a Next.js interface, an OpenAI-powered orchestration layer, eight typed MCP tools, a deterministic policy engine, and PostgreSQL persistence.

AccioJob India AI Open â€” Round 2 Â· AI Engineer / Build

[Architecture](docs/architecture.md) Â· [MCP tool catalog](docs/mcp-tools.md)

> **Current checkpoint:** The application, MCP endpoint, commerce services, policy checks, order lifecycle, confirmation flow, frontend shell, and local quality gates are implemented. Local TypeScript, ESLint, 12 unit tests, production build, and a production-dependency audit have passed. A dedicated Twiggy Neon database, applied migrations, seeded database, live OpenAI calls, authenticated MCP integration, evaluation run, and deployment remain pending.

## What it does

- **Discover:** Search a demo corpus of 120 restaurants and 3,000 dishes across six Indian cities.
- **Respect restrictions:** Enforce profile diet and allergen rules, plus request-level budget and ETA ceilings in server-side code.
- **Build a cart:** Support add, set, remove, and replace operations while keeping a cart scoped to one restaurant.
- **Preview before ordering:** Calculate item totals and ETA, validate current prices and restaurant availability, and create an expiring, single-use confirmation.
- **Require approval:** Genie does not receive the `place_order` tool. The application calls it only after an explicit approval action. Orders requiring a high-value acknowledgement use a second confirmation.
- **Track and cancel:** Expose order status, a derived lifecycle timeline, ETA, and cancellation while the order is still eligible.

## Architecture

```text
Browser (Next.js + React + Motion)
          |
          | authenticated chat / cart / order requests
          v
Next.js App Router API
  |                 |
  | Genie           | REST endpoints
  | orchestration   |
  v                 v
OpenAI model     Commerce services
  |
  | typed MCP tools (place_order withheld)
  v
/mcp â€” Streamable HTTP
  |
  v
Policy + commerce domain services
  |
  v
Drizzle ORM â†’ PostgreSQL (Neon target)
```

The MCP endpoint is also intended for external MCP clients. Each request is authenticated with an opaque bearer token whose hash is stored in the database. Genie mints a short-lived, conversation-scoped token when it connects to the MCP server.

See [docs/architecture.md](docs/architecture.md) for request flows, constraints, persistence, and deployment boundaries.

## MCP tools

| Tool | Purpose | Effect |
|---|---|---|
| `search_restaurants` | Find eligible restaurants in the user's service city | Read |
| `get_menu` | Return structured menu data without descriptions | Read |
| `add_to_cart` | Add, set, remove, or replace a dish | Write |
| `view_cart` | Read the authenticated user's active cart | Read |
| `preview_order` | Validate the cart and create an expiring confirmation | Write: confirmation |
| `place_order` | Consume a valid confirmation and create an order | Write: order |
| `track_order` | Read status, timeline, ETA, and cancellation eligibility | Read |
| `cancel_order` | Cancel an eligible order owned by the caller | Write |

The server registers all eight tools. The Genie model receives seven: the server deliberately withholds `place_order` and invokes it only after approval. The separate `POST /api/eval/token` endpoint provisions a fresh evaluation user and bearer token; it is not an MCP tool.

Full input/output details are in [docs/mcp-tools.md](docs/mcp-tools.md).

## Dataset

The source archive is `data/twiggy_genie_v1.zip` (87,361 bytes). Inspection found:

- 120 restaurants, 3,000 dishes, and 40 sample intents.
- Six cities: Bengaluru, Mumbai, Delhi, Hyderabad, Pune, and Chennai.
- Seven allergen labels: gluten, tree nut, peanut, soy, dairy, egg, and shellfish.
- Both daytime and overnight opening-hour intervals.

This is a demonstration dataset, not a live restaurant inventory or delivery integration. Restaurant and dish descriptions are stored for source fidelity but excluded from MCP/model tool output.

## What's implemented vs. still pending

| Capability | Status |
|---|---|
| Next.js App Router + TypeScript | Implemented; local typecheck/build pass |
| Drizzle schema + migrations | Files generated and committed; not yet applied to a Twiggy database |
| Password auth + database sessions | Implemented; database runtime test pending |
| Eight typed MCP tools + `/mcp` route | Implemented; unauthenticated request returns expected HTTP 401 |
| Genie â†’ MCP orchestration | Implemented; live OpenAI call pending credentials |
| Diet, allergen, budget, and ETA policy checks | Implemented; unit-tested policy subset |
| Cart, preview, confirmation, and order lifecycle | Implemented; live database test pending |
| Persistent per-user chat rate limit | Implemented in PostgreSQL schema; runtime test pending |
| Frontend shell and Motion interactions | Implemented; visual/device QA still required |
| Dedicated Twiggy Neon database | Pending |
| Migrations applied and dataset seeded | Pending |
| Authenticated MCP Inspector / smoke test | Pending |
| 25-intent live evaluation | Pending |
| Vercel deployment | Pending |

## Local verification

Verified on the development workstation at this checkpoint:

- `npm run typecheck` â€” pass
- `npm run lint` â€” pass
- `npm test` â€” 12 / 12 pass
- `npm run build` â€” pass
- `npm audit --omit=dev` â€” 0 reported production dependency vulnerabilities
- Local production landing route â€” HTTP 200
- Unauthenticated `/mcp` â€” HTTP 401, expected

These checks do not establish that Neon, OpenAI, authenticated MCP calls, or production deployment have been integration-tested.

## Local setup

Prerequisites: Node.js 22 (20.9+ minimum), npm, a dedicated PostgreSQL/Neon database, and an OpenAI API key.

```powershell
npm ci
Copy-Item .env.example .env.local
# Edit .env.local with the real connection string and API key.

npm run db:migrate
npm run db:seed
npm run dev
```

Do not use another project's database. The Twiggy database must be provisioned separately before migrations and seeding.

Quality gates:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm audit --omit=dev
```

## Environment variables

| Variable | Required | Purpose |
|---|---:|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `APP_URL` | Yes for Genie chat | Origin used by the server-side MCP client |
| `OPENAI_API_KEY` | Yes for live chat | Server-side model provider key |
| `OPENAI_MODEL` | No | Model name; defaults to `gpt-4.1-mini` |
| `CHAT_RATE_LIMIT_PER_MINUTE` | No | Per-user chat limit; defaults to 12 |
| `SESSION_TTL_DAYS` | No | Session lifetime; defaults to 30 days |
| `EVAL_TOKEN_EXPIRY` | No | Expiry timestamp for evaluation bearer tokens |
| `ORDER_ACCEPTED_SECONDS` | No | Order lifecycle threshold |
| `ORDER_PREPARING_SECONDS` | No | Order lifecycle threshold |
| `ORDER_OUT_FOR_DELIVERY_SECONDS` | No | Order lifecycle and cancellation threshold |
| `ORDER_DELIVERED_SECONDS` | No | Order lifecycle threshold |
| `DB_POOL_SIZE` | No | PostgreSQL pool size |

The authoritative template is [.env.example](.env.example). Never commit `.env.local`, production credentials, or tokens. Configure an account-level provider spend limit before making the application public.

## Docker

A multi-stage Dockerfile builds a standalone Next.js runtime image. Apply database migrations and seed the dataset as a separate one-off task before starting application replicas; do not run migrations in the web container's startup command.

```powershell
docker build -t twiggy-genie .
docker run --rm -p 3000:3000 --env-file .env.local twiggy-genie
```

Run database tasks through the builder stage as one-off jobs (not from the web container's startup command):

```powershell
docker build --target builder -t twiggy-genie-tools .
docker run --rm --env-file .env.local --entrypoint npm twiggy-genie-tools run db:migrate
docker run --rm --env-file .env.local --entrypoint npm twiggy-genie-tools run db:seed
```

## Repository map

| Path | Purpose |
|---|---|
| `app/` | Next.js pages and API routes |
| `app/mcp/` | Authenticated Streamable HTTP MCP endpoint |
| `components/` | Chat, cart, auth, order, and UI components |
| `src/server/auth/` | Session and bearer-token authentication |
| `src/server/chat/` | Constraint parsing, MCP client, and rate limiting |
| `src/server/db/` | Drizzle schema, database client, dataset mapping |
| `src/server/domain/` | Search, cart, policy, location, and order services |
| `src/server/mcp/` | MCP request authentication and tool registration |
| `drizzle/` | SQL migrations and migration metadata |
| `data/` | Versioned source dataset archive |
| `scripts/` | Dataset seeding, MCP smoke test, and evaluation runner |
| `tests/` | Unit tests |
| `docs/` | Architecture and MCP tool catalog |

## Delivery conventions

- `main` is the stable baseline; `dev` is the integration branch.
- Feature branches merge into `dev` through pull requests.
- Release pull requests promote `dev` into `main`.
- Use merge commits; do not squash.
- Keep commits scoped to one concern and run the quality gates before merging.
- The `feat/genie-interface` branch is reserved for the frontend handoff; do not merge it until it has been reviewed.

---

**Twiggy Genie â€” dining conversations with tool calls that never lie.**
