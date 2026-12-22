# Twiggy Genie

**A dining concierge built around MCP.** Genie turns a natural-language food request into restaurant discovery, compliant dish selection, a reviewable cart, and an explicitly approved order. The application combines a Next.js interface, Groq-powered orchestration, eight typed MCP tools, a deterministic policy engine, and PostgreSQL persistence.

AccioJob India AI Open â€” Round 2 Â· AI Engineer / Build

[Architecture](docs/architecture.md) Â· [MCP tool catalog](docs/mcp-tools.md)

> **Current checkpoint:** Groq is configured locally on `feat/llm-providers` with `openai/gpt-oss-120b` at low reasoning effort. TypeScript, ESLint, and 21 unit tests pass. The native Groq SDK streaming/sequential-tool smoke, authenticated chat allergen refusal, two-acknowledgement high-value order flow, and all-eight-tool authenticated MCP smoke pass. The dedicated Twiggy Neon database has all three migrations applied and the 120-restaurant / 3,000-dish dataset seeded. The complex high-value turn still needs a repeatable latency benchmark before production duration can be raised.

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
Groq model       Commerce services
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
| Next.js App Router + TypeScript | Implemented; production build passes |
| Drizzle schema + migrations | All three migrations applied to the dedicated Twiggy Neon database |
| Password auth + database sessions | Signup, session creation, and authenticated chat verified |
| Eight typed MCP tools + /mcp route | Authenticated smoke passed across all eight tools |
| Genie to MCP orchestration | Groq streaming and sequential search, menu, cart, and preview flow passed |
| Diet, allergen, budget, and ETA policy checks | Unit tests plus live peanut-allergen refusal and high-value confirmation passed |
| Cart, preview, confirmation, and order lifecycle | Live order preview and two-acknowledgement gate verified; test order cancelled |
| Persistent per-user chat rate limit | Timestamp serialization corrected and live chat requests verified |
| Frontend shell and Motion interactions | Implemented; visual/device QA still required |
| Dedicated Twiggy Neon database | Provisioned and reachable |
| Migrations applied and dataset seeded | Applied; 120 restaurants and 3,000 dishes verified |
| Authenticated MCP smoke test | All eight tools verified |
| Gemini secondary provider and pre-first-token fallback | Pending |
| 25-intent live evaluation | Pending; repeatable full-run evaluation still required |
| Vercel deployment | Pending |

## Local verification

Verified on the development workstation at this checkpoint:

- npm run typecheck - pass
- npm run lint - pass
- npm test - 20 / 20 pass
- Groq SDK streaming and sequential tool test - pass
- Live chat allergen and high-value confirmation tests - pass
- Authenticated eight-tool MCP smoke test - pass
- npm run build - pass
- Neon migrations and seed counts - pass
## Local setup

Prerequisites: Node.js 22 (20.9+ minimum), npm, a dedicated PostgreSQL/Neon database, and a Groq API key.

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

Provider verification (with a populated `.env.local` and Groq selected):

```powershell
npm run llm:smoke
npm run dev  # in a separate terminal
npm run groq:app-smoke
npm run mcp:smoke
```

## Environment variables

| Variable | Required | Purpose |
|---|---:|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `APP_URL` | Yes for Genie chat | Origin used by the server-side MCP client |
| `LLM_PROVIDER` | No | Selects `groq`; Groq is the primary provider |
| `LLM_MODEL` | No | Optional Groq model override; defaults to `openai/gpt-oss-120b` |
| `GROQ_API_KEY` | Required when Groq is selected | Server-side Groq API key |
| `GROQ_REASONING_EFFORT` | No | GPT-OSS reasoning effort; defaults to `low` for interactive tool latency |


| `CHAT_RATE_LIMIT_PER_MINUTE` | No | Per-user chat limit; defaults to 12 |
| `SESSION_TTL_DAYS` | No | Session lifetime; defaults to 30 days |
| `EVAL_TOKEN_EXPIRY` | No | Expiry timestamp for evaluation bearer tokens |
| `ORDER_ACCEPTED_SECONDS` | No | Order lifecycle threshold |
| `ORDER_PREPARING_SECONDS` | No | Order lifecycle threshold |
| `ORDER_OUT_FOR_DELIVERY_SECONDS` | No | Order lifecycle and cancellation threshold |
| `ORDER_DELIVERED_SECONDS` | No | Order lifecycle threshold |
| `DB_POOL_SIZE` | No | PostgreSQL pool size |

The authoritative template is [.env.example](.env.example). Groq is the explicit primary provider, configured with `LLM_PROVIDER=groq` and `GROQ_API_KEY`. Cross-provider fallback is not enabled yet; Gemini secondary-provider support is a separate implementation milestone. Never commit `.env.local`, production credentials, or tokens. Configure provider usage limits before making the application public.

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
| `src/server/llm/` | Groq provider selection and provider error handling |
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
