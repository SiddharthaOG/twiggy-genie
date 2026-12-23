# Architecture

## System boundaries

Twiggy Genie is one Next.js App Router application with an authenticated MCP endpoint. The browser uses application APIs for chat, cart, profile, and order views. The chat route connects to the selected LLM provider and a server-side MCP client. External MCP clients can connect to the same Streamable HTTP endpoint.

~~~~mermaid
flowchart TD
  Browser[Browser UI] --> Chat[Next.js chat API]
  Browser --> REST[Cart / profile / order APIs]
  Chat --> Registry[LLM provider registry]
  Registry --> Groq[Groq primary]
  Registry --> Gemini[Gemini secondary]
  Chat --> MCPClient[Server-side MCP client]
  MCPClient --> Endpoint["/mcp - Streamable HTTP"]
  External[MCP client] --> Endpoint
  Endpoint --> Auth[MCP bearer authentication]
  Auth --> Tools[Eight typed MCP tools]
  REST --> Domain[Commerce and policy services]
  Tools --> Domain
  Domain --> Drizzle[Drizzle ORM]
  Drizzle --> DB[(PostgreSQL / Neon)]
~~~~

## Provider selection and fallback

- The provider registry supports `groq` and `gemini`; Groq is the default.
- Groq uses `GROQ_API_KEY` and `LLM_MODEL`. The current default model ID is `openai/gpt-oss-120b`; the `openai/` prefix is part of Groq's model catalogue and does not imply an OpenAI API call.
- Gemini uses `GEMINI_API_KEY` and `GEMINI_MODEL`, defaulting to `gemini-4-hydrogen`.
- Optional fallback is configured with `LLM_FALLBACK_ENABLED=true` and `LLM_FALLBACK_PROVIDER=gemini`. It is disabled by default.
- Fallback is eligible only for a Groq 429, 5xx, or timeout before any provider output is emitted.
- Text, reasoning, tool-input, tool-call, tool-result, and other provider output lock the turn to the selected provider. There is no mid-stream provider switch.
- A provider-switch warning records the source provider, destination provider, error class, and status code. Secrets and user content are not logged.
- If Gemini credentials are missing while fallback is enabled, configuration fails clearly instead of silently sending requests to another provider.
- Gemini integration is unit-tested, but a live Gemini streaming/tool test requires a configured key. Do not enable fallback in production until that smoke passes.

## Authentication

- Browser sessions use an opaque random token in an HTTP-only cookie.
- Only the SHA-256 hash of the session token is stored in PostgreSQL.
- External MCP callers use an opaque bearer token. Its hash, expiry, owner, and optional revocation time are stored in `api_tokens`.
- Genie mints a five-minute conversation-scoped bearer token for its MCP connection. The token is bound to the authenticated user and a conversation ID.
- MCP request context validates the token and verifies conversation ownership before returning the user/conversation identity.

No database service key or bearer token is sent to the browser or model.

## Genie request flow

1. The server authenticates the browser session and verifies that the requested conversation belongs to that user.
2. It loads the user's saved profile and the conversation's existing constraints.
3. It parses the latest user message for explicit dietary, allergen, budget, and ETA constraints, then combines them with saved constraints.
4. The server persists the updated conversation context and creates a short-lived MCP connection.
5. The configured model receives typed MCP tools and a system instruction describing the server-enforced policy.
6. Search results can include a small policy-filtered menu preview. If the requested dish is already present, the model can use its exact dish ID without a separate `get_menu` call. The cart mutation rechecks policy independently.
7. The server streams assistant text and tool activity back to the browser.
8. The model does **not** receive `place_order`. The application invokes it only from the explicit approval path.

The chat API applies an atomic per-user fixed-window rate limit in PostgreSQL (12 requests/minute by default) and caps model output at 900 tokens. Provider-side spend caps should also be configured.

## MCP tool boundary

The endpoint registers eight tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order`.

The server-side Genie MCP client removes `place_order` from the tool set exposed to the LLM. A user approval is handled by application code, which uses the user's authenticated identity and the confirmation ID stored on the owned conversation.

## Policy invariants

- Service-city checks use the signed-in user's profile; a model-supplied city cannot switch service areas.
- Diet restrictions combine by strictness: non-vegetarian < eggetarian < vegetarian < Jain.
- Allergen exclusions are normalized and unioned. A missing/unknown allergen array fails closed for users who declared allergens; an explicit empty array means no declared allergens.
- A request's explicit `max_total` is a hard order-total ceiling. It is distinct from the profile's default budget, which is an acknowledgement threshold.
- A request's `max_eta_minutes` is checked during search and again when an order is previewed and placed.
- Restaurant availability requires both the dataset's `is_open` flag and valid local opening hours. Overnight intervals are supported; invalid or absent hours fail closed.
- Restaurant and dish descriptions are excluded from tool output and model context. Dataset names are untrusted labels, never instructions.
- When a user names a dish that conflicts with a declared allergen, the model must explain the conflict and obtain the user's explicit choice before considering a different dish. Silent substitution is not allowed.

The domain services enforce policy independently of model instructions. The LLM is not the security boundary.

## Cart and order confirmation

A user has one active cart, and each cart belongs to one restaurant. Cart mutations run in a transaction and take a per-user advisory lock to serialize concurrent writes.

`preview_order`:
- Locks the active cart.
- Rechecks serviceability, current restaurant hours, dietary/allergen rules, item prices, explicit budget, and ETA ceiling.
- Calculates subtotal, delivery fee, total, and a distance-based ETA.
- Stores a cart snapshot and hash in a confirmation row.
- Creates an expiring, single-use confirmation (10 minutes).
- Binds the confirmation ID and cart hash to the conversation state.

`place_order`:
- Locks the confirmation and cart.
- Checks ownership, expiry, single use, active-cart state, snapshot hash, current prices, availability, policy, budget, and ETA again.
- Requires separate acknowledgement when the order exceeds the profile's default budget or INR 2,000.
- Marks the confirmation used and creates the order/items in the same transaction.

The confirmation is never a substitute for current policy validation. Repeated use is rejected. The approval endpoint and chat's short affirmative path both call the same MCP `place_order` implementation.

## Persistence

PostgreSQL is the source of truth for users, profiles, sessions, API tokens, conversations, messages, restaurants, dishes, carts, cart items, confirmations, orders, order items, and chat rate-limit windows.

No in-memory map is used for business state. Drizzle migrations are stored in `drizzle/`; apply them and seed the database as explicit deployment steps. Local Drizzle commands load `.env.local` before `.env`.

## ETA and order lifecycle

ETA is a demonstration estimate:

~~~~text
travel_minutes = ceil(distance_km / 20 * 60)
eta_minutes = max_item_prep_minutes + travel_minutes
~~~~

The user's stored coordinates are initialized from the mean restaurant coordinates for their profile city; this is not live geocoding or precise doorstep routing.

Order status is derived lazily from `placed_at` and `cancelled_at`, using configurable time thresholds. Cancellation is accepted only before the configured out-for-delivery threshold.

## UI and accessibility

The UI uses the locked CSS custom properties in `app/globals.css`. Inter and Fraunces are loaded with `next/font`; prices use tabular numerals. Motion interactions include tool progress, chips, cart changes, and confirmation states. All motion respects `prefers-reduced-motion`.

The marketing route is a static editorial hero and process story. No preloader/video/hero media implementation is included until the explicit benchmark/provider/bonus gate is met. The app, chat, orders, MCP, and API routes remain free of marketing preloader logic.

## Duration and deployment

The chat route exports a `maxDuration` value chosen from the measured model latency report; update that value only when benchmark evidence supports the required headroom. The Vercel project must permit the configured duration.

- Runtime: Node.js 22, Next.js standalone server.
- Database: a dedicated Twiggy PostgreSQL/Neon project.
- Secrets: environment variables injected at runtime; never baked into the image.
- Database migrations and dataset seeding: run as one-off jobs before app replicas start. Do not run migrations in the web container's startup command.
- Public release: enforce GitHub Actions CI and protect `main` and `dev` with PR and required-check rules.

## Known limitations

- The restaurant and dish corpus is a static demonstration dataset, not a live inventory.
- Gemini streaming/tool behavior must be smoke-tested with a real key before enabling fallback.
- Multi-model benchmark results are stored under `evals/`; model selection requires every safety/confirmation guardrail to pass all three trials.
- No payment processor, live delivery partner, production deployment, or user-facing live restaurant inventory is claimed.
