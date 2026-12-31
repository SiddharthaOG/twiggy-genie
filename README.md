# Twiggy Genie

A conversational food-ordering concierge and MCP server that turns natural-language requests into restaurant discovery, menu comparison, persistent cart management, and explicitly confirmed demo orders. Built for diners who want diet, allergen, spice, and budget rules enforced by backend services instead of trusted to model prose.

[Live Demo](https://twiggy-genie-lac.vercel.app/) · [Repository](https://github.com/SiddharthaOG/twiggy-genie) · [Architecture](docs/architecture.md) · [MCP Tools](docs/mcp-tools.md) · [Evaluation Reports](evals/)

The catalogue uses seeded demonstration data (`120` restaurants, `3,000` dishes across Bengaluru, Chennai, Delhi, Hyderabad, Mumbai, and Pune) and simulated order lifecycle timing. Live restaurant inventory, payments, and courier tracking are not connected.

## Architecture & Engineering Decisions

### 1. Server-owned safety and confirmation boundaries
The model interprets user intent and calls typed MCP tools, but `src/server/domain/policy.ts`, `src/server/chat/server-guardrails.ts`, and `src/server/chat/guarded-tool-set.ts` own every hard constraint. Saved dietary and allergen restrictions (normalized via `drizzle/0006_canonical_peanut_allergen.sql`) cannot be overridden by model text. `preview_order` creates a server-persisted confirmation record without placing an order; `place_order` is withheld from model control and requires explicit server-validated user approval (including a second acknowledgement on high-value orders via `drizzle/0003_pending_high_value_guardrail.sql`).

### 2. Shared MCP tool surface with conversation-bound auth
Both the Next.js chat interface and external MCP clients invoke the same Streamable HTTP endpoint at `/mcp` (`src/server/mcp/register-tools.ts`). Authentication separates cookie sessions (`src/server/auth/session.ts`) from bearer tokens (`src/server/auth/bearer.ts` / `src/server/mcp/auth.ts`), enforcing owner-only cart access and cross-restaurant mutation rejection.

### 3. Authoritative search, serviceability, and ETA semantics
`src/server/domain/search.ts` treats `is_open` as authoritative (excluding closed restaurants), computes ETA from the fastest dish matching the active request constraints, filters spicy requests at level `4+`, and distinguishes cross-city menu discovery from orderable serviceability enforced on cart mutations.

### 4. Provider abstraction and bounded database retries
`src/server/llm/provider.ts` configures Groq (`openai/gpt-oss-120b` default, `GROQ_REASONING_EFFORT=low`) as the primary model with optional Gemini fallback (`LLM_FALLBACK_ENABLED=false` by default). Transient DB retries (`src/server/db/retry.ts`) apply only to read-only operations to avoid duplicate side effects on cart or order writes.

### 5. Route-aware WebGL contour backdrop
The UI pairs a custom Three.js full-screen shader quad (`components/ui/webgl-grid-scene.tsx`) rendering smooth SDF contour ribbons with route-specific intensity configs (`background-config.ts`), pointer/scroll responsiveness, `prefers-reduced-motion` gating, and a CSS fallback when WebGL is unavailable.

## Tech Stack

| Layer | Technology | Version | Responsibility |
| --- | --- | --- | --- |
| Framework | Next.js / React | `16.5.3` / `19.3.1` | App Router UI, API routes, and standalone build |
| Language / Styling | TypeScript / Tailwind CSS | `6.0.3` / `4.3.5` | Type checking and styling |
| Database / ORM | Neon PostgreSQL / Drizzle ORM | `postgres 4.3.0` / `0.45.4` | Schema, migrations, carts, confirmations, orders |
| AI / MCP | Vercel AI SDK / `@ai-sdk/groq` / `@ai-sdk/google` / `@modelcontextprotocol/server` | `7.1.16` / `^4.0.101` / `^4.0.148` / `2.6.0` | Chat streaming, provider routing, Streamable HTTP MCP |
| Graphics / Motion | Three.js / Motion | `^0.188.0` / `15.0.3` | Route-aware shader backdrop and UI motion |
| Validation / Auth | Zod / bcryptjs | `4.6.7` / `3.0.3` | Input schemas and password hashing |
| Observability | `@opentelemetry/api` / `@vercel/otel` | `1.9.0` / `2.3.0` | Telemetry and step-level timing |
| Testing | `tsx --test` / Playwright / ESLint | `4.23.16` / `^1.66.1` / `9.39.5` | Unit/integration tests, browser E2E, linting |

## MCP Tools (`/mcp`)

`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order` are exposed over Streamable HTTP at `/mcp`. Full schemas and authentication rules are in [docs/mcp-tools.md](docs/mcp-tools.md).

## Local Development

### Prerequisites

- Node.js `>=20.9.0` (Node 22 recommended) and npm
- PostgreSQL development or Preview database
- Groq API key (Gemini API key optional)

### Setup and startup

```powershell
npm ci
Copy-Item .env.example .env.local
# Populate DATABASE_URL, APP_URL, and GROQ_API_KEY in .env.local.
npm run db:migrate
npm run db:seed
npm run dev
```

Open `http://localhost:3000`. Key optional settings from `.env.example` include `LLM_PROVIDER`, `LLM_MODEL`, `GROQ_REASONING_EFFORT`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `LLM_FALLBACK_ENABLED`, `MCP_ALLOWED_ORIGINS`, `CHAT_RATE_LIMIT_PER_MINUTE` (`12`), `DB_POOL_SIZE` (`5`), `SESSION_TTL_DAYS` (`30`), and simulated order timing (`ORDER_ACCEPTED_SECONDS`–`ORDER_DELIVERED_SECONDS`).

## Testing

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

- **Unit & integration (`tests/*.test.ts`):** Policy enforcement, allergen/dietary rules, confirmation tool calls, high-value guardrail, cart session isolation, search regressions, rate limiting, DB retries, MCP auth/CORS, LLM provider selection, and background/imagery tests. The 2026-12-27 reliability report recorded **122 passed, 0 failed, 1 skipped**.
- **Browser & visual checks:** `npm run test:e2e:local` (auth + chat session flow), `npm run test:e2e:ui` (390×844 & 360×800 cart/order harness), and `npm run test:e2e:visual` (4 viewports: 1440×900, 1280×800, 390×844, 360×800).
- **Provider & evaluation scripts:** `npm run eval`, `npm run groq:benchmark`, `npm run groq:app-smoke`, `npm run mcp:smoke`, `npm run high-value:positive-smoke`, `npm run high-value:negative-smoke`. Always target a dedicated development or Preview database.

## Benchmarks & Engineering Impact

Latest full-suite evaluation snapshot (`evals/results-groq-20b-2026-12-27.md`, scoring version `release-eval-v3-tool-backed-values`, live clock, `10,000 ms` inter-intent delay, `0` retries used, **Groq `openai/gpt-oss-20b`**, generated `2026-12-27T11:25:44.880Z`):

| Metric | Value | Notes / Provenance |
| --- | --- | --- |
| Task success (25-intent slice) | `18/25` (`72.0%`) | 40 sample intents exist in the dataset; 25 were run in this snapshot |
| Hard dietary / allergen constraint violations | `0` | Authoritative server-side enforcement across all 25 intents |
| Value-integrity failing intents | `3/25` | Intents #13, #19, and #22 |
| Dish-price line accuracy (checked / mismatches) | `87 / 4` | `4` incorrect dish-price lines across intents #13 (`3`) and #22 (`1`) |
| Unverified dish / restaurant mentions | `10 / 0` | All `10` unverified dish mentions occurred on intent #19 |
| Checked restaurant-ETA lines / mismatches | `0 / 0` | Not exercised on matching rows in this run |
| Average tool calls per intent | `1.44` | `search_restaurants`, `add_to_cart`, `preview_order` |
| Latency avg / p50 / p95 (nearest rank) | `37,548 ms` / `27,135 ms` / `98,838 ms` | Single run, `n=25`; cost unavailable (token usage omitted from stream) |

**Other recorded checks (not comparable as full-suite baselines):**
- **Groq `openai/gpt-oss-120b` single-intent smoke:** Intent #1 passed `1/1` (`3` tool calls, `0` violations). A full 25-intent run was blocked by Groq TPD quota (`199,472 / 200,000` used) before producing a score.
- **Deterministic guard-path checks:** Dataset intents #11 and #19 passed `1/1` each without model calls.
- **Instrumented Gemini traces (`evals/latency_breakdown.md`, 2026-12-22):** Single allergen refusal `38.1s` (after `276d201`, down from `52.45s` prior trace) and high-value preview `42.02s`. Neither is a p50/p95 sample.
- **Not benchmarked yet:** Full 25-intent `openai/gpt-oss-120b` baseline/comparison, full 40-intent evaluation pass, token-cost per intent, and post-change Gemini `thinkingLevel = low` multi-step p50/p95.

## Project Structure

| Path | Purpose |
| --- | --- |
| `app/` | Next.js App Router pages, API routes, `/genie`, and `/mcp` |
| `components/` | Chat, discovery, cart, auth, orders, and WebGL backdrop UI |
| `src/server/auth/` | Cookie sessions, bearer tokens, and password hashing |
| `src/server/chat/` | Constraint parser, clarification state, guardrails, MCP client |
| `src/server/domain/` | Search, policy, location, cart, and order state services |
| `src/server/llm/` | Groq primary / Gemini fallback provider selection |
| `src/server/mcp/` | MCP auth, CORS, and tool registration |
| `src/server/db/` | Drizzle schema, client, dataset map, and read-only retry helper |
| `drizzle/` | SQL migrations (`0000`–`0007`) |
| `evals/` | Benchmark reports, raw JSON results, and latency breakdowns |
| `tests/` | Unit, integration, and browser E2E test suites |
| `docs/` | Architecture and MCP tool reference |
