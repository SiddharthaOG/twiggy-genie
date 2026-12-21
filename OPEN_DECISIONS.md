# Open decisions and defaults

Updated: 21 Dec 2026

## Defaults adopted

1. DigitalFittingRoom reference: proceed without it. Use the v5 warm editorial food direction and Motion micro-interactions. Request the reference only if Kimi returns and offers to take over frontend.
2. Dataset: archive located at `data/twiggy_genie_v1.zip`, 87,361 bytes. Inspected: 120 restaurants, 3,000 dishes and 40 intents. Field mapping is grounded in the dataset README/JSON; behavior decisions still require eval validation.
3. GitHub: assume `SiddharthaOG/twiggy-genie`. It was not found in the connected account repository list or public API lookup. Initialize locally; connect when the public repo exists and is accessible.

## Dataset findings

- Restaurants: `id,name,city,cuisine,description,lat,lng,rating,open_hours,is_open,price_band`.
- Dishes: `id,restaurant_id,name,veg_type,jain_friendly,spice_level,allergens,price,prep_minutes,rating`.
- `veg_type`: `veg`, `egg`, `nonveg`.
- Cities: Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai (20 restaurants each).
- Opening hours: 108 use 10:00-23:00; 12 use 18:00-02:00. No malformed values observed.
- Restaurant open flags: 111 true, 9 false.
- All dishes have an allergen array; 875 arrays are explicitly empty.
- Allergen vocabulary: gluten, tree_nut, peanut, soy, dairy, egg, shellfish.
- Six descriptions match prompt-injection indicators. Their contents are deliberately omitted.
- Jain-friendly is never true for an egg/non-veg dish in this dataset.
- Forty intents comprise eight recurring patterns repeated five times. Thirty-nine profiles omit budget; one provides ₹400. One intent requests ten items and expects renewed confirmation above ₹2,000.

## Remaining decisions

- Database isolation: the connected Neon account currently exposes a project named `DigitalFittingRoom`. Do not reuse its database. Provision a separate Twiggy Genie Neon project or provide a dedicated Twiggy connection string before migration/seed/runtime tests.
- Local secrets: `.env.local` is absent. Do not create a placeholder credentials file or infer secrets. Copy `.env.example` and enter real credentials locally when ready.
- GitHub: `SiddharthaOG/twiggy-genie` is not present. Local Git is initialized with `main`, `dev`, `feat/backend-hardening`, and `feat/genie-interface`; no remote is configured. Push/PR setup waits until the public repo is created.
- LLM default: OpenAI via `@ai-sdk/openai`, model `gpt-4.1-mini`; an API key is required. A database-backed per-user chat limit (12 requests/minute by default) and 900-token output cap are implemented. A provider-side spend cap is still required before public launch.
- Default profile budget when omitted: ₹500. This is a guidance threshold, not an explicit order cap; over-default orders require acknowledgement, not hard rejection.
- Opening hours: `is_open=false` always closes the restaurant. When true, validate `open_hours` in Asia/Kolkata, including overnight intervals. Malformed/missing hours fail closed.
- Unknown/missing allergen arrays are blocked for users with allergies; explicit empty arrays mean no declared allergens.
- Eval tests accept an injected fixed clock; production always uses current server time.
- Verify actual provider availability, pricing and rate limits before public deployment.
- Confirm public GitHub repository creation/access before pushing.
