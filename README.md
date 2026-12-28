# Twiggy Genie

**A conversational food-ordering concierge with MCP at its core.**

Twiggy Genie translates a natural-language food request into restaurant discovery, constraint-aware menu selection, a reviewable cart and an explicitly approved demo order. The model interprets the request; the application server owns catalogue facts, user restrictions, cart state and order authority.

- **Live demo:** https://twiggy-genie-lac.vercel.app/
- **Repository:** https://github.com/SiddharthaOG/twiggy-genie
- **Architecture:** [docs/architecture.md](docs/architecture.md)
- **MCP reference:** [docs/mcp-tools.md](docs/mcp-tools.md)
- **Dataset audit:** [DATASET_AUDIT.md](DATASET_AUDIT.md)

> **Demo scope:** The restaurant and menu catalogue is seeded demonstration data. This is not connected to live restaurant inventory, a real delivery fleet or payment rails. Orders exercise the application's persisted demo-order lifecycle.

## The problem

A food-ordering agent must do more than produce a convincing answer. It must not invent menu items or prices, ignore a dietary restriction, mutate another user's cart, or treat an ambiguous message as permission to order.

Twiggy Genie separates conversational intelligence from transactional authority:

1. The model interprets the user's intent and selects from typed tools.
2. Server-side domain services perform search, filtering, pricing, serviceability, cart and order validation.
3. PostgreSQL stores the authoritative user, profile, conversation, cart, confirmation and order state.
4. The server—not the model—enforces explicit approval before an order can be placed.

## What it does

- Discover restaurants across six supported Indian cities.
- Browse structured menus and compare eligible dishes.
- Apply vegetarian, vegan, Jain, allergen, spice, price and budget constraints.
- Add, update, remove and replace cart items.
- Enforce cart ownership, one-restaurant-per-cart and service-city rules.
- Revalidate the cart and create an expiring order preview.
- Persist a single-use confirmation for the order approval step.
- Place, track and cancel eligible demo orders.
- Expose the experience through the web chat and a compatible MCP client.

The seeded dataset contains 120 restaurants, 3,000 dishes and 40 sample evaluation intents across Bengaluru, Chennai, Delhi, Hyderabad, Mumbai and Pune. The published benchmark snapshot evaluates the first 25 intents. See the dataset audit and versioned files in `data/`.

### Demo access

Open the live demo and create an account through **Sign up**. There are no shared or hardcoded demo credentials. Each account gets its own saved food profile, session and cart; the seeded restaurant/menu catalogue is shared demo data. Automated test accounts are synthetic. The confirmation lifecycle smoke tests clean up their accounts; the visual smoke creates a disposable QA account and should run only against a Preview/test database.

## Architecture

```mermaid
flowchart TD
  U[User or MCP client] --> W[Next.js web application]
  W --> C[Chat API]
  C --> L[Groq or Gemini model]
  L --> T[Typed MCP tools]
  T --> D[Domain services]
  D --> P[Server-owned policy and validation]
  D --> DB[(Neon PostgreSQL)]
  DB --> D
  D --> T
  T --> C
  C --> W
  W --> U
  C -. explicit user approval .-> A[Confirmation validation]
  A --> O[Order lifecycle]
  O --> DB
```

| Layer | Implementation |
|---|---|
| Web application | Next.js App Router, React, TypeScript, Tailwind CSS, Motion |
| Agent orchestration | Vercel AI SDK |
| Primary model provider | Groq |
| Optional provider | Gemini |
| Tool protocol | Streamable HTTP MCP at `/mcp` |
| Persistence | PostgreSQL on Neon |
| ORM and migrations | Drizzle ORM and SQL migrations |
| Hosting | Vercel web application |

The MCP server registers eight tools. The conversational model is intentionally exposed to six: `view_cart` is not model-exposed, and `place_order` is withheld from model control. The server handles cart reads and order placement through its own authenticated flow. In particular, the server validates the user's explicit approval against a server-owned confirmation before creating an order.

## Ambient visual system

A single route-aware ambient background is mounted by `app/layout.tsx` inside `BackgroundProvider`. `AmbientBackdrop` supplies the warm editorial CSS fallback and ambient colour orbs, then renders `WebGLGridScene` once for the whole application.

The WebGL scene is a full-screen quad rendered by Three.js, not a perspective floor or wall mesh. Its fragment shader builds a layered harmonic scalar field and draws smooth topographic contour ribbons from that field. `fwidth()` provides screen-space anti-aliasing so the lines stay smooth across viewport sizes and device-pixel ratios. Route masks keep the background quieter behind important content; diagonal framing guides are limited to the landing page and preloader.

Pointer movement creates a broad, damped wake, while scroll progress adds subtle drift. Animation uses frame-rate-independent exponential damping, pauses when the document is hidden, and handles WebGL context loss/restoration and cleanup. Reduced-motion users receive a stationary render without an animation loop. When WebGL cannot initialise, the route-aware CSS hairline/radial fallback remains visible.

The main implementation points are `components/ui/background-provider.tsx` (route and motion state), `components/ui/background-config.ts` (route profiles), `components/ui/ambient-backdrop.tsx` (root composition), `components/ui/webgl-grid-scene.tsx` (shader and renderer lifecycle), and the `.tw-vector-grid-fallback` / `.tw-webgl-grid-canvas` rules in `app/globals.css`.

## MCP tools

| Tool | Responsibility | Effect |
|---|---|---|
| `search_restaurants` | Find restaurants that satisfy the request and service-city rules | Read |
| `get_menu` | Retrieve structured menu information | Read |
| `add_to_cart` | Add, set, remove or replace a cart item | Cart mutation |
| `view_cart` | Read the authenticated user's active cart | Read |
| `preview_order` | Revalidate the cart and create an expiring confirmation | Confirmation write |
| `place_order` | Consume a valid confirmation after explicit approval | Order write |
| `track_order` | Read an owned order's status and timeline | Read |
| `cancel_order` | Cancel an eligible order owned by the caller | Order write |

MCP bearer tokens are scoped to a conversation/session. Web requests use the authenticated session. Tool schemas, transport details and authentication expectations are documented in [docs/mcp-tools.md](docs/mcp-tools.md).

## Server-side safety invariants

These rules are enforced in application code and database-backed domain operations. They do not depend on the model following a prompt.

1. **Catalogue truth:** Dish IDs, names, restaurant IDs, prices and other catalogue facts must originate from current server/tool results.
2. **Diet and allergens:** Saved profile restrictions are authoritative. A conflicting dish is rejected at the domain boundary, even if a model attempts a tool call.
3. **Cart ownership:** Every cart operation is scoped to the authenticated user and active cart.
4. **Restaurant consistency:** A cart cannot silently mix restaurants.
5. **Serviceability:** A menu can be discoverable without being orderable from a different service city. Cart and order operations enforce serviceability.
6. **Preview is not an order:** Preview creates a persisted confirmation; it does not place an order.
7. **Explicit approval:** The server validates the confirmation and approval before calling the order-creation path. The model cannot bypass this gate.
8. **Mutation safety:** Tool calls are serialised. Automatic database retries are limited to safe read-only operations.

## Model providers

Groq is the default provider. Gemini can be selected directly or configured as an optional fallback.

| Variable | Purpose |
|---|---|
| `LLM_PROVIDER` | `groq` (default) or `gemini` |
| `LLM_MODEL` | Optional Groq model override; default is `openai/gpt-oss-120b` |
| `GROQ_API_KEY` | Server-side Groq credential |
| `GROQ_REASONING_EFFORT` | Optional GPT-OSS reasoning configuration |
| `GEMINI_API_KEY` | Server-side Gemini credential |
| `GEMINI_MODEL` | Optional Gemini model override |
| `LLM_FALLBACK_ENABLED` | Enables fallback only when explicitly configured |
| `LLM_FALLBACK_PROVIDER` | Currently supports `gemini` |

The `openai/` prefix in `openai/gpt-oss-120b` is part of the model identifier served by Groq; it does not mean the application is calling the OpenAI API. Provider fallback is limited to eligible failures before output is emitted. The application does not switch providers mid-stream.

Provider availability and quota are separate from application correctness. A quota, authentication or transport failure makes a model evaluation blocked/inconclusive. It is not a behavioural pass.

## Run locally

### Requirements

- Node.js 20.9 or newer (Node 22 recommended)
- npm
- A dedicated PostgreSQL/Neon development database
- A Groq API key for the default provider
- Optional Gemini API key

### Install

```powershell
npm ci
Copy-Item .env.example .env.local
```

Set the required values in `.env.local`. At minimum, configure `DATABASE_URL`, `APP_URL` and `GROQ_API_KEY`. Keep `.env.local` private. Never commit provider keys, database URLs, session tokens or other credentials.

### Migrate, seed and start

```powershell
npm run db:migrate
npm run db:seed
npm run dev
```

Open http://localhost:3000.

### Run the production standalone build locally

The full release evaluation should target the built standalone server, not a hot-reloading development server. After configuring `.env.local`:

```powershell
npm run build
New-Item -ItemType Directory -Force .next/standalone/.next/static | Out-Null
Copy-Item .next/static/* .next/standalone/.next/static/ -Recurse -Force
New-Item -ItemType Directory -Force .next/standalone/public | Out-Null
Copy-Item public/* .next/standalone/public/ -Recurse -Force
$env:DOTENV_CONFIG_PATH = ".env.local"
$env:HOSTNAME = "127.0.0.1"
$env:PORT = "3000"
$env:APP_URL = "http://127.0.0.1:3000"
node -r dotenv/config .next/standalone/server.js
```

Keep this server running in one terminal while running the evaluation or browser tests in another. Use only a disposable Preview/test database.

Use a disposable development or Preview database. Never run seed scripts, synthetic-user tests or evaluation traffic against Production.

## Environment configuration

[.env.example](.env.example) is the source of truth for supported variables and safe placeholders.

| Variable | When used | Description |
|---|---|---|
| `DATABASE_URL` | Required | PostgreSQL connection string |
| `APP_URL` | Local chat/MCP | Application origin used by server-side MCP requests |
| `LLM_PROVIDER` | Optional | Model provider selection |
| `LLM_MODEL` | Optional | Groq model identifier |
| `GROQ_API_KEY` | Groq | Groq API credential |
| `GROQ_REASONING_EFFORT` | Optional | GPT-OSS reasoning effort |
| `GEMINI_API_KEY` | Gemini | Gemini API credential |
| `GEMINI_MODEL` | Optional | Gemini model identifier |
| `LLM_FALLBACK_ENABLED` | Optional | Defaults to disabled |
| `LLM_FALLBACK_PROVIDER` | Optional | Fallback provider |
| `CHAT_RATE_LIMIT_PER_MINUTE` | Optional | Per-user chat rate limit |
| `SESSION_TTL_DAYS` | Optional | Session lifetime |
| `DB_POOL_SIZE` | Optional | Database pool sizing |
| `EVAL_NOW` | Evaluation only | Fixed clock for deterministic opening-hours tests |
| `EVAL_INTENT_COUNT` | Evaluation only | Number of dataset intents to execute |
| `EVAL_INTENT_OFFSET` | Evaluation only | First intent index |
| `EVAL_CALL_DELAY_MS` | Evaluation only | Delay between intent requests |
| `EVAL_MAX_RETRIES` | Evaluation only | Retry count for eligible transient provider failures |

Other optional values are documented in `.env.example`.

## Test and quality gates

Run the static and unit checks before opening a pull request:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

The database-backed cart isolation test is opt-in and is skipped by the standard unit suite.

### MCP and cart isolation

Run only against a disposable Preview/test database:

```powershell
$env:RUN_CART_ISOLATION_TESTS = "1"
npx tsx --test tests/cart-session.integration.test.ts
```

This test exercises separate users and conversation-bound MCP tokens, owner cart mutation/read, cookie/MCP cart parity, cross-restaurant rejection, allergen enforcement, preview/confirmation persistence, preview without order placement and second-user isolation. Do not run it against Production.

### Browser and visual regression checks

```powershell
npm run test:e2e:local
npm run test:e2e:ui
npm run test:e2e:visual
```

The local browser test exercises the real local app against the configured test environment. The UI harness covers cart and order interaction edge cases. The visual smoke creates one disposable QA account. It refuses the known Production Neon endpoint and requires `VISUAL_SMOKE_ALLOW_DB_WRITES=1`; set that only after confirming `DATABASE_URL` points to a disposable Preview/test database. For a visual acceptance run, capture and inspect the landing page and Genie screen at desktop and mobile viewports; check horizontal overflow, clipped content, console errors, page errors and failed requests. A passing build alone is not visual QA.

### Provider smoke tests

```powershell
npm run llm:smoke
npm run groq:app-smoke
npm run mcp:smoke
npm run llm:gemini-smoke
npm run groq:benchmark
```

Gemini smoke tests require a valid Gemini credential. These checks do not replace the 25-intent application evaluation.

### High-value confirmation lifecycle

Run only against a disposable Preview/test database:

```powershell
npm run high-value:positive-smoke
npm run high-value:negative-smoke
```

The positive smoke verifies two-step acknowledgement, synthetic demo-order placement, tracking and cancellation, then removes its test account. The negative smoke verifies premature placement is rejected and declining leaves the cart intact with no order. Never run these scripts against Production.

## The 25-intent benchmark

To reproduce the published benchmark, use the same local standalone app, Preview database and selected model provider:

```powershell
$env:EVAL_INTENT_COUNT = "25"
$env:EVAL_INTENT_OFFSET = "0"
$env:EVAL_CALL_DELAY_MS = "10000"
$env:EVAL_MAX_RETRIES = "2"
npm run eval
```

The application process and evaluation process must use the same provider/model configuration. Restart the app after changing providers. Use `EVAL_NOW` only when a fixed opening-hours clock is required by the test.

The evaluator records per-intent success, tool calls and outputs, hard-constraint violations, recommendation provenance, dish-price integrity, ETA integrity, latency and available cost/token data. Review each failed intent and its tool transcript; an aggregate percentage is not enough.

**Published benchmark snapshot: 18/25 (72%) using Groq GPT-OSS 20B.** The run recorded zero hard-constraint violations but three value-integrity failures, including incorrect dish-price lines and unverified dish mentions. This is a transparent measured snapshot, not a model-acceptance pass or a claim that every ordering path is bug-free. A provider quota/outage is blocked or inconclusive, not a behavioural pass. Do not edit expected outcomes or weaken scoring rules to increase the score.

Results are stored under `evals/` as JSON/Markdown evidence. Keep the exact provider, model, dataset version, run configuration and generated timestamp with every result.

## Deployment safety

The application is built for a Next.js standalone deployment. Configure production environment variables in the hosting platform and apply migrations through a controlled migration step.

- Do not seed demo data into Production.
- Do not run synthetic-user or evaluation tests against Production.
- Verify the deployed commit, environment variables, database branch and health checks before promotion.
- Keep the live demo available while the competition review window is open.

Current demo: https://twiggy-genie-lac.vercel.app/

## Repository map

| Path | Purpose |
|---|---|
| `app/` | Next.js pages and API routes |
| `app/mcp/` | Streamable HTTP MCP endpoint |
| `components/` | Chat, discovery, cart, authentication and order UI |
| `src/server/auth/` | Session and bearer-token authentication |
| `src/server/chat/` | Intent constraints, MCP client and rate limiting |
| `src/server/llm/` | Provider selection and fallback policy |
| `src/server/db/` | Drizzle schema, database client and dataset mapping |
| `src/server/domain/` | Search, policy, location, cart and order services |
| `src/server/mcp/` | MCP authentication and tool registration |
| `drizzle/` | SQL migrations and migration metadata |
| `data/` | Versioned dataset and evaluation inputs |
| `scripts/` | Seeding, smoke tests, evaluation and benchmarks |
| `tests/` | Unit, regression and integration tests |
| `docs/` | Architecture and MCP tool reference |
| `evals/` | Model evaluation artifacts |
| `reports/` | Local-only visual screenshots and working reports (ignored by Git) |

## Branch workflow

- `main` is the stable release baseline.
- `dev` is the integration branch.
- Work in focused feature/fix branches and merge through pull requests.
- Require typecheck, lint, unit tests, integration checks where applicable and a production build.
- Preserve merge commits and inspect diffs before merging or deleting branches.
- Keep secrets and generated local environment files out of Git.

## Verification status

**Current ambient-background revision verified: 28 December 2026.** The broader application evidence is maintained in [evals/FINAL_RELIABILITY_REPORT_2026-12-27.md](evals/FINAL_RELIABILITY_REPORT_2026-12-27.md) and [evals/visual-smoke-2026-12-27.json](evals/visual-smoke-2026-12-27.json). Visual screenshots are retained locally under `reports/visual-smoke-2026-12-27/`.

- TypeScript typecheck: passed.
- Unit tests: 130 passed, 0 failed, 1 intentionally skipped (the database-backed cart isolation test is opt-in).
- ESLint: 0 errors and 0 warnings.
- Next.js standalone production build: passed. The standalone test bundle must include `.next/static` and `public` alongside `.next/standalone`.
- Ambient WebGL contour revision: typecheck, lint, unit tests, production build and UI cart/order harness passed; browser rendering was inspected at 1440 x 900 and 390 x 844 with no console or page errors. The full database-backed visual smoke remains restricted to an explicitly allowlisted disposable Preview/test database.
- UI cart/order harness: passed at 390 x 844 and 360 x 800, including focus management, cart mutation races, quantity bounds, preview gating, order cancellation and reduced-motion behavior.
- Real local browser flow: signup, profile save, logout, login, authenticated chat session and fresh Genie render passed; no console or page errors.
- Responsive visual smoke: passed at 1440 x 900, 1280 x 800, 390 x 844 and 360 x 800. Landing and Genie had no horizontal overflow. Genie composer and welcome heading were visible at all four viewports; no console errors, page errors, failed requests or HTTP errors were recorded.
- Preview-backed MCP/cart integration: passed 1/1, including conversation-bound MCP authentication, cookie/MCP cart parity, cross-restaurant rejection, allergen rejection, persistent preview confirmation, no order during preview and second-user isolation.
- High-value positive and negative order smokes: passed. The positive path required two acknowledgements, placed a synthetic Preview demo order, tracked and cancelled it, then cleaned up the test user. The negative path rejected premature placement and verified a decline leaves zero orders.
- Groq GPT-OSS 120B application smoke: intent 1 passed 1/1 with search, cart addition and server-authored preview; no value-integrity or constraint violations.
- Published Groq GPT-OSS 20B benchmark (`evals/results-groq-20b-2026-12-27.json`): **18/25 (72%)**, zero hard-constraint violations, three value-integrity failures, four incorrect dish-price lines and ten unverified dish mentions. Average latency was 37.5 seconds; cost data was unavailable.
- A later Groq GPT-OSS 120B full-suite attempt was blocked by the account's 200,000 tokens/day quota before it could produce a valid behavioural score. The separate 120B application smoke passed 1/1.

The 18/25 snapshot is the result being published for this release. It is not represented as 25/25, a clean acceptance pass or a guarantee of bug-free model behaviour.

Earlier visual smoke runs inadvertently created seven synthetic QA users, profiles, sessions and 14 conversations in Production Neon. A read-only audit found zero carts, confirmations or orders for those accounts. They have not been deleted; Production cleanup requires explicit approval. No Production migrations or real orders were performed.
