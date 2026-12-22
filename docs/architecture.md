# Architecture

## System boundaries

Twiggy Genie is one Next.js App Router application with an authenticated MCP endpoint. The browser uses the application API for chat, cart, profile, and order views. Genie uses the same MCP server exposed to external clients.

```mermaid
flowchart TD
  Browser[Browser UI] --> Chat[Next.js chat API]
  Browser --> REST[Cart / profile / order APIs]
  Chat --> LLM[Groq orchestration]
  LLM --> MCPClient[Server-side MCP client]
  MCPClient --> Endpoint["/mcp â€” Streamable HTTP"]
  External[MCP client] --> Endpoint
  Endpoint --> Auth[MCP bearer authentication]
  Auth --> Tools[Eight typed MCP tools]
  REST --> Domain[Commerce and policy services]
  Tools --> Domain
  Domain --> Drizzle[Drizzle ORM]
  Drizzle --> DB[(PostgreSQL / Neon)]
```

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
5. The model receives typed MCP tools and a system instruction describing the server-enforced policy.
6. The server streams assistant text and tool activity back to the browser.
7. The model does **not** receive `place_order`. The application invokes it only from the explicit approval path.

The chat API also applies an atomic per-user fixed-window rate limit in PostgreSQL (12 requests/minute by default) and caps model output at 900 tokens. Set a provider-side spend cap as well.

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
- Restaurant and dish descriptions are excluded from tool output and model context. Treat all dataset names as untrusted labels.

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
- Requires a separate acknowledgement when the order exceeds the profile's default budget or â‚¹2,000.
- Marks the confirmation used and creates the order/items in the same transaction.

The confirmation is never a substitute for current policy validation. Repeated use is rejected. The API's approval endpoint and the chat's short affirmative path both call the same MCP `place_order` implementation.

## Persistence

PostgreSQL is the source of truth for users, profiles, sessions, API tokens, conversations, messages, restaurants, dishes, carts, cart items, confirmations, orders, order items, and chat rate-limit windows.

No in-memory map is used for business state. Drizzle migrations are stored in `drizzle/`; apply them and seed the database as explicit deployment steps.

## ETA and order lifecycle

ETA is a demonstration estimate:

`travel_minutes = ceil(distance_km / 20 * 60)`

`eta_minutes = max_item_prep_minutes + travel_minutes`

The user's stored coordinates are initialized from the mean restaurant coordinates for their profile city; this is not live geocoding or precise doorstep routing.

Order status is derived lazily from `placed_at` and `cancelled_at`, using configurable time thresholds. Cancellation is accepted only before the configured out-for-delivery threshold.

## Deployment

- Runtime: Node.js 22, Next.js standalone server.
- Database: a dedicated Twiggy PostgreSQL/Neon project.
- Secrets: environment variables injected at runtime; never baked into the image.
- Database migrations and dataset seeding: run as one-off jobs before app replicas start. Do not run migrations in the web container's startup command.
- Public release: enforce GitHub Actions CI and protect `main` and `dev` with PR and required-check rules.

## Known checkpoint limitations

The local checkpoint has a dedicated Neon round-trip, three applied migrations, and a seeded 120-restaurant / 3,000-dish dataset. TypeScript, ESLint, production build, and 20 unit tests pass. A real native Groq SDK streaming test verifies sequential tool dispatch; authenticated smoke tests verify allergen refusal, two-stage high-value confirmation, and all eight MCP tools. A repeatable multi-model latency benchmark, Gemini pre-first-token fallback, full intent evaluation, and production deployment remain outstanding.

