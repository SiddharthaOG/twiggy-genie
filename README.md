# Twiggy Genie

**A dining concierge built around MCP.** Genie turns a natural-language food request into restaurant discovery, compliant dish selection, a reviewable cart, and an explicitly approved order.

The application combines a Next.js interface, a provider-neutral LLM adapter (Groq primary, Gemini optional fallback), eight typed MCP tools, deterministic policy enforcement, and PostgreSQL persistence.

[Architecture](docs/architecture.md) | [MCP tool catalog](docs/mcp-tools.md)

> **Current checkpoint (23 Dec 2026):** Local branch `feat/llm-providers`; Groq is configured primary (`openai/gpt-oss-120b`) and Gemini (`gemini-4-hydrogen`) is configured as the optional fallback. OpenAI has been removed. A live Gemini allergen-refusal smoke passed; the high-value server-owned state machine passed separate positive and negative API/MCP acceptance tests against Neon. A fresh Gemini high-value model run was blocked by provider quota, and Groq generation quota remains unverified. Keep fallback disabled until both provider capacity and repeated guardrail trials are available. See `reports/HIGH_VALUE_ACCEPTANCE_2026-12-22.md`, `evals/latency_breakdown.md`, and `evals/RELEASE_EVALUATION.md`.

## What it does

- **Discover:** Search a demonstration corpus of 120 restaurants and 3,000 dishes across six Indian cities.
- **Respect constraints:** Apply diet, Jain, allergen, price, budget acknowledgement, availability, and ETA policies in server-side domain services.
- **Build a basket:** Add or change items in a single-restaurant cart.
- **Preview:** Revalidate the cart and create a short-lived, single-use confirmation.
- **Confirm:** Place an order only after explicit user approval. High-value orders can require a second acknowledgement.
- **Track and cancel:** Expose the order lifecycle, ETA estimate, and eligible cancellation.

This is a demonstration ordering system, not live restaurant inventory, payment processing, or a real delivery integration.

## Architecture

The browser talks to the Next.js application. The chat route calls the selected LLM provider and a server-side MCP client. The MCP server registers all eight tools; the Genie model receives six because `view_cart` is omitted from its toolset and `place_order` is withheld until explicit approval.

The data layer uses Drizzle ORM and PostgreSQL (Neon). User sessions, conversations, carts, confirmations, and orders are database-backed.

See [docs/architecture.md](docs/architecture.md) for request flows, provider fallback rules, policy invariants, persistence, and deployment boundaries.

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

The server registers all eight tools. The Genie model receives six: `view_cart` is omitted from the model toolset, while `place_order` is withheld and invoked only after approval. The separate `POST /api/eval/token` endpoint provisions an evaluation user and bearer token; it is not an MCP tool.

Full input/output details are in [docs/mcp-tools.md](docs/mcp-tools.md).

## Dataset

The source archive is `data/twiggy_genie_v1.zip` (87,361 bytes; SHA-256 recorded in [DATASET_AUDIT.md](DATASET_AUDIT.md)). It contains 120 restaurants, 3,000 dishes, and 40 sample intents across Bengaluru, Chennai, Delhi, Hyderabad, Mumbai, and Pune.

Restaurant and dish descriptions are retained for source fidelity but excluded from MCP/model tool output. This prevents untrusted description text from being treated as instructions.

## Providers

- `LLM_PROVIDER=groq` is the primary path.
- `LLM_MODEL` selects the Groq model; the current default is `openai/gpt-oss-120b`. The `openai/` prefix is part of the model identifier returned by Groq; no OpenAI API client is used.
- `LLM_PROVIDER=gemini` selects Gemini directly. `GEMINI_MODEL` defaults to `gemini-4-hydrogen`.
- Optional fallback uses `LLM_FALLBACK_ENABLED=true` and `LLM_FALLBACK_PROVIDER=gemini`. It is disabled by default.
- Fallback is allowed only when Groq returns 429, 5xx, or timeout before any provider output has been emitted. There is no mid-stream provider switch.
- `place_order` remains server-side only and the confirmation state machine is independent of provider choice.

The chat route currently allows 90 seconds. No post-optimization route-level p95 has been established; the 25-intent harness percentiles are not suitable for timeout sizing. Groq `openai/gpt-oss-120b` remains primary; Gemini is configured as an optional fallback and quota limited. A valid Gemini API key is required to enable fallback. Run `npm run llm:gemini-smoke` after configuring it to verify a real Gemini stream and sequential tool dispatch. Never commit `.env.local`, provider keys, database URLs, bearer tokens, or other credentials.

## Local verification

Prerequisites: Node.js 22 (20.9+ minimum), npm, a dedicated PostgreSQL/Neon database, and a Groq API key.

```powershell
npm ci
Copy-Item .env.example .env.local
# Set DATABASE_URL and GROQ_API_KEY in .env.local.
npm run db:migrate
npm run db:seed
npm run dev
```

Quality gates:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

Provider and application checks:

```powershell
npm run llm:smoke
npm run groq:app-smoke
npm run mcp:smoke
npm run llm:gemini-smoke
npm run groq:benchmark
```

The Gemini smoke prints a skip result when `GEMINI_API_KEY` is absent. The benchmark queries the authenticated Groq `/models` endpoint and records inaccessible candidate IDs as unavailable rather than assuming old model names remain active.

## Environment variables

| Variable | Required | Purpose |
|---|---:|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `APP_URL` | Yes for local Genie chat | Local origin used by the server-side MCP client; deployed Vercel runtimes fall back to `VERCEL_URL` |
| `LLM_PROVIDER` | No | `groq` (default) or `gemini` |
| `LLM_MODEL` | No | Groq model override |
| `GROQ_API_KEY` | When Groq is selected | Server-side Groq API key |
| `GROQ_REASONING_EFFORT` | No | GPT-OSS reasoning effort: low, medium, or high |
| `GEMINI_API_KEY` | When Gemini is selected or fallback enabled | Server-side Google Gemini API key |
| `GEMINI_MODEL` | No | Gemini model override; default `gemini-4-hydrogen` |
| `LLM_FALLBACK_ENABLED` | No | Defaults to `false`; explicitly enable Groq-to-Gemini fallback |
| `LLM_FALLBACK_PROVIDER` | No | Defaults to `gemini`; currently Gemini is the only supported fallback |
| `CHAT_RATE_LIMIT_PER_MINUTE` | No | Per-user chat request limit; defaults to 12 |
| `SESSION_TTL_DAYS` | No | Session lifetime; defaults to 30 days |
| `EVAL_TOKEN_EXPIRY` | No | Expiry timestamp for evaluation bearer tokens |
| `EVAL_NOW` | No | Fixed opening-hours clock for local/test runs only; ignored when `NODE_ENV=production` |
| `ORDER_ACCEPTED_SECONDS` | No | Order lifecycle threshold |
| `ORDER_PREPARING_SECONDS` | No | Order lifecycle threshold |
| `ORDER_OUT_FOR_DELIVERY_SECONDS` | No | Order lifecycle and cancellation threshold |
| `ORDER_DELIVERED_SECONDS` | No | Order lifecycle threshold |
| `DB_POOL_SIZE` | No | PostgreSQL pool size |

The authoritative template is [.env.example](.env.example). The Drizzle configuration loads `.env.local` before `.env` for local database commands. Keep fallback disabled until repeated high-value model runs and the three-trial guardrail benchmark pass.

## Model evaluation

The local harness supports deterministic slices so two providers can cover the 25-intent set without repeating the same prompts. Set the same `LLM_PROVIDER`/model in the local Next.js server and the evaluation process; restart the server between provider runs. For example, run 13 intents at offset 0 on Groq, then 12 intents at offset 13 on Gemini. Configure `EVAL_INTENT_COUNT`, `EVAL_INTENT_OFFSET`, `EVAL_CALL_DELAY_MS` (default 10,000 ms), and `EVAL_MAX_RETRIES` (default 2). Retryable HTTP 429/503 and pre-output quota errors use exponential backoff. Each run writes provider- and slice-specific JSON/Markdown files under `evals/`.

For stable opening-hours cases, set `EVAL_NOW` in the local app server environment before starting it (for example `2026-12-22T12:00:00.000Z`). The opening-hours helper honours this only outside production. Vercel deployments set `NODE_ENV=production`, so the fixed clock is ignored there.
## Docker

A multi-stage Dockerfile builds a standalone Next.js runtime image. Apply database migrations and seed the dataset as a separate one-off task before starting application replicas; do not run migrations in the web container's startup command.

```powershell
docker build -t twiggy-genie .
docker run --rm -p 3000:3000 --env-file .env.local twiggy-genie
```

## Repository map

| Path | Purpose |
|---|---|
| `app/` | Next.js pages and API routes |
| `app/mcp/` | Authenticated Streamable HTTP MCP endpoint |
| `components/` | Chat, cart, auth, order, and UI components |
| `src/server/auth/` | Session and bearer-token authentication |
| `src/server/chat/` | Constraint parsing, MCP client, and rate limiting |
| `src/server/llm/` | Provider registry, model selection, and fallback policy |
| `src/server/db/` | Drizzle schema, database client, dataset mapping |
| `src/server/domain/` | Search, cart, policy, location, and order services |
| `src/server/mcp/` | MCP request authentication and tool registration |
| `drizzle/` | SQL migrations and migration metadata |
| `data/` | Versioned source dataset archive |
| `scripts/` | Seeding, smoke tests, evaluation, and benchmarking |
| `tests/` | Unit and regression tests |
| `docs/` | Architecture and MCP tool catalog |
| `evals/` | Reproducible model benchmark artifacts |

## Delivery conventions

- `main` is the stable baseline; `dev` is the integration branch.
- Feature branches merge into `dev` through pull requests.
- Release pull requests promote `dev` into `main`.
- Use merge commits; do not squash.
- Keep commits scoped to one concern and run the quality gates before merging.

## Release checkpoint â€” December 24, 2026

- **Production URL:** https://twiggy-genie-lac.vercel.app
- **Release base:** 80d6fc648c677a64701733021836e7038328c690; this release adds sticky story, loader and interaction polish on a dedicated feature branch.
- **Visual scope:** sticky six-stage process narrative, richer step illustrations and progress, deliberate readiness-based brand preloader, reduced-motion fallback, shared button/nav/tap interactions, and responsive mobile chapter progress.
- **Availability note:** restaurant and dish availability uses the current local opening-hours window. Closed or unparseable availability must fail closed. Acceptance uses D1444 before 23:00 IST and D1731 in its after-18:00 IST window; record the actual IST timestamp with the result.
- **Evaluation:** preserve the measured **11/25** result. This visual release does not claim a new model benchmark.
- **Acceptance boundary:** the mobile-cart-overlay issue was corrected in PR #12 and promoted in PR #13. The post-polish capture summary is the source of truth for Preview/confirmation/order lifecycle, reload restoration and mobile sheet acceptance. Anything not recorded as passed remains unverified.
- **Protected scope:** MCP transport, evaluation-token route, policy engine, confirmation transaction, model defaults, route duration and evaluation scripts remain outside this UI-only release.

## Final production acceptance checkpoint - 24 December 2026

- **Production URL:** https://twiggy-genie-lac.vercel.app
- **Production application release SHA:** `bf80f976101846025507d9205dc9bfc155e1c775` on `main` (merge commit for the Chapter 06 sticky-offset correction).
- **Application deployment:** `dpl_ALnBik6Pb1JznEgZtVKnYKZPfbTM` — READY in `sin1`; canonical production alias `https://twiggy-genie-lac.vercel.app`.
- **Capture artifacts:** `reports/design_iteration/2026-12-24/after-4/` on the acceptance PC. The combined Playwright run completed with no fatal script error.
- **Order lifecycle verified:** Order `c11887df-1295-44fc-9864-82393e5c013b`, Biryani Hub 70, D1731 Sprouts Chaat (Special), ₹270. Confirmation returned HTTP 200 / `placed`; order API and Track requests returned HTTP 200; Cancel returned HTTP 200 and the button became disabled. After reload, the chat history and cancelled order card returned. Desktop `/orders`, order detail and their mobile counterparts listed the cancelled order.
- **Neon evidence:** confirmation `used_at` and order `placed_at` both `2026-12-24T13:52:31.799Z`; order `cancelled_at` `2026-12-24T13:52:33.922Z`. Profile language was `en`; allergens contained `peanuts`. Synthetic account was deleted after evidence capture.
- **Mobile evidence:** composer visible and enabled; mini-cart and bottom sheet opened; Preview rendered; hit-test target was the Confirm button and the mobile-cart overlay was absent. The separate composer hit-test was inconclusive because the sampled point was outside the viewport; visibility and enabled state passed. No horizontal overflow at 390×844.
- **Language:** Hinglish reply observed; English reply after switching back passed the capture's Hinglish-token heuristic; selector persisted as `en`.
- **Sticky offset correction:** the pre-fix `after-4` capture measured stage positions `305, 112, 112, 112, 112, 42px`; the prior 96px outer-layout padding did not extend the grid-row sticky boundary. This release removes that ineffective rule and applies `padding-bottom:72px` to `.tw-process-chapters-column`, the right-hand grid item containing all six chapters. The stage remains `position:sticky; top:112px`; the added 72px covers the measured 70px Chapter 06 shortfall. CSS geometry predicts a Chapter 06 stage top near 112px, but no post-patch browser coordinate capture was run because the remote browser quota was nearly exhausted. Treat the CSS correction as shipped; the final pixel position remains unmeasured.
- **Loader:** 2,642 ms in the final production capture.
- **Browser diagnostics:** zero console errors, page errors, request failures or HTTP 5xx responses.
- **Repository hygiene and secret scan:** repository public; `.env.local` ignored; worktree clean after capture. Requested high-confidence patterns (`sk-`, `gsk_`, `AIza`, authenticated `postgres://` / `postgresql://` URIs) had no matches across 83 fetched commits dated 21–24 Dec 2026; documented `.env.example` placeholders excluded. Dec 26 is future-dated relative to this checkpoint, so it is not part of the available history window.
- **Evaluation:** retain the measured **11/25** result. No benchmark improvement is claimed.
- **Protected scope:** `/mcp`, `/api/eval/token`, policy engine, confirmation transaction, model defaults, `maxDuration=90`, and evaluation scripts remain untouched.
