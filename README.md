# Twiggy Genie

**A conversational food-ordering concierge with MCP at its core.**

Twiggy Genie turns a natural-language food request into restaurant discovery, menu selection, a reviewable cart and an order placed after explicit user approval.

- **Live demo:** https://twiggy-genie-lac.vercel.app/
- **Repository:** https://github.com/SiddharthaOG/twiggy-genie
- **Architecture:** [docs/architecture.md](docs/architecture.md)
- **MCP reference:** [docs/mcp-tools.md](docs/mcp-tools.md)

The restaurant and menu catalogue uses seeded demonstration data. Order status is simulated; live restaurant inventory, payments and courier tracking are not connected.

## What it does

- Discover restaurants across Bengaluru, Chennai, Delhi, Hyderabad, Mumbai and Pune.
- Browse structured menus and compare dishes.
- Apply dietary, allergen, spice, price and budget preferences.
- Manage a persistent cart and review its contents.
- Preview an order and confirm it before placement.
- Track and cancel eligible demo orders.
- Use the same core operations through the web chat or an MCP client.

The dataset contains 120 restaurants, 3,000 dishes and 40 sample evaluation intents.

## How it works

The model interprets the request and selects from typed tools. Application services and PostgreSQL handle catalogue data, user restrictions, pricing, cart ownership, serviceability, confirmation and order state.

\`\`\`mermaid
flowchart TD
  U[User or MCP client] --> W[Next.js application]
  W --> C[Chat API]
  C --> L[Groq or Gemini]
  L --> T[Typed MCP tools]
  T --> D[Domain services]
  D --> DB[(Neon PostgreSQL)]
  DB --> D
  D --> T
  T --> C
  C --> W
  C --> A[User approval]
  A --> O[Demo order lifecycle]
  O --> DB
\`\`\`

## Ambient visual system

The application uses a route-aware Three.js background built from a full-screen shader quad. A harmonic field creates smooth contour ribbons, with pointer and scroll interaction adding subtle movement. The scene adapts to each route, respects reduced-motion preferences and falls back to a CSS treatment when WebGL is unavailable.

Main implementation: \`components/ui/webgl-grid-scene.tsx\`, \`components/ui/background-config.ts\`, \`components/ui/background-provider.tsx\` and \`components/ui/ambient-backdrop.tsx\`.

## MCP tools

| Tool | Purpose |
|---|---|
| \`search_restaurants\` | Find restaurants |
| \`get_menu\` | Retrieve a restaurant menu |
| \`add_to_cart\` | Add or update cart items |
| \`view_cart\` | Read the active cart |
| \`preview_order\` | Validate the cart and create an order preview |
| \`place_order\` | Place an order after approval |
| \`track_order\` | Read order status |
| \`cancel_order\` | Cancel an eligible order |

The MCP endpoint uses Streamable HTTP at \`/mcp\`. Authentication and tool schemas are described in [docs/mcp-tools.md](docs/mcp-tools.md).

## Run locally

### Requirements

- Node.js 20.9 or newer (Node 22 recommended)
- npm
- PostgreSQL development database
- Groq API key; Gemini is optional

### Install and configure

\`\`\`powershell
npm ci
Copy-Item .env.example .env.local
\`\`\`

Set \`DATABASE_URL\`, \`APP_URL\` and \`GROQ_API_KEY\` in \`.env.local\`. Other supported options are listed in the same file.

### Migrate, seed and start

\`\`\`powershell
npm run db:migrate
npm run db:seed
npm run dev
\`\`\`

Open http://localhost:3000.

## Checks

\`\`\`powershell
npm run typecheck
npm run lint
npm test
npm run build
\`\`\`

Browser checks are available through \`npm run test:e2e:local\`, \`npm run test:e2e:ui\` and \`npm run test:e2e:visual\`. Use a dedicated development or Preview database for database-backed checks.

## Evaluation

The recorded 25-intent evaluation on Groq GPT-OSS 20B showed:

- **18/25 intents completed (72%).**
- **0 hard-constraint violations.**
- **3 value-integrity failures**, involving dish-price lines and unverified dish mentions.

Evaluation inputs and outputs are maintained in [evals/](evals/).

## Deployment

The Next.js application is deployed on Vercel and uses PostgreSQL on Neon. \`main\` is the production branch and \`dev\` is the integration branch.

## Project structure

| Path | Purpose |
|---|---|
| \`app/\` | Next.js pages and API routes |
| \`components/\` | Chat, discovery, cart, authentication and order UI |
| \`src/server/auth/\` | Session and bearer-token authentication |
| \`src/server/chat/\` | Chat orchestration and MCP client |
| \`src/server/llm/\` | Model provider selection |
| \`src/server/db/\` | Database schema and data access |
| \`src/server/domain/\` | Search, policy, cart and order services |
| \`src/server/mcp/\` | MCP authentication and tool registration |
| \`drizzle/\` | SQL migrations |
| \`data/\` | Seed dataset and evaluation inputs |
| \`scripts/\` | Database, smoke-test and evaluation scripts |
| \`tests/\` | Unit and integration tests |
| \`docs/\` | Architecture and MCP documentation |

---

**Twiggy Genie — from craving to confirmed demo order.**
