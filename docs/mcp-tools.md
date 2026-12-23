# MCP tool catalog

Endpoint: `/mcp` (Streamable HTTP).

All tools require a valid bearer token. Results are scoped to the authenticated token owner. Names and structured fields are returned; restaurant/dish descriptions are deliberately excluded.

## 1. `search_restaurants`

Search restaurants in the signed-in user's service city. Supports name/cuisine query, cuisine, vegetarian-only, maximum dish price, minimum rating, maximum ETA, open-now filter, result limit, and structured constraints.

Results include up to four menu-preview dishes already filtered by effective policy. The model may use an exact returned dish ID directly; `add_to_cart` still validates all constraints independently. The server rejects attempts to search outside the profile's service city.

## 2. `get_menu`

Input: `restaurant_id` and optional structured constraints.

Returns restaurant metadata and structured dishes: IDs, names, prices, veg type, Jain-friendly flag, egg compatibility, spice level, normalized allergens, prep time, and compatibility with the effective profile/request policy. Description text is not returned. Use it when the requested dish is absent from the search preview or the user asks for the full menu.

## 3. `add_to_cart`

Input includes `dish_id`, optional quantity (1-20), and one of `add`, `set`, `remove`, or `replace`. Replacement can identify the prior dish and explicitly request replacing a cart from another restaurant.

The service validates ownership scope, service city, restaurant availability, diet, allergens, quantity, single-restaurant cart rules, and explicit budget. Mutations are transactional.

## 4. `view_cart`

Returns the authenticated user's active cart, restaurant, items, subtotal/total, orderability, and effective constraints. It does not return another user's cart.

## 5. `preview_order`

Validates the active cart and returns a confirmation ID, expiry timestamp, line items, totals, ETA, effective constraints, acknowledgements required, and warnings.

Previewing is not placing an order. The confirmation is single-use, expires after ten minutes, and is bound to a snapshot/hash of the cart.

## 6. `place_order`

Input: `confirmation_id` and optional `confirm_high_value`.

Creates an order only when the confirmation is owned by the caller, unexpired, unused, and still matches the active cart. It revalidates policy, menu prices, restaurant availability, budget, and ETA. A high-value/default-budget acknowledgement may require a second call after the first acknowledgement prompt.

**Genie model boundary:** The MCP server registers this tool, but the server-side Genie MCP client removes it from the tool set exposed to the LLM. The application calls it only after explicit user approval.

## 7. `track_order`

Input: `order_id`.

Returns the order's current derived status, ETA, reached timeline events, restaurant, and whether cancellation is still available. The service only returns orders owned by the authenticated user.

## 8. `cancel_order`

Input: `order_id`.

Cancels an order owned by the authenticated user if it has not reached the out-for-delivery threshold. Repeated cancellation is idempotent; cancellation after the threshold is rejected.

## Separate evaluation endpoint

`POST /api/eval/token` provisions a fresh evaluation user/profile and returns a random opaque bearer token. The endpoint is an HTTP API route, not an MCP tool. The token expires according to `EVAL_TOKEN_EXPIRY`.

## Local smoke test

After setting `.env.local`, applying migrations, seeding the dataset, and starting the application:

~~~~powershell
$env:APP_URL = "http://localhost:3000"
$env:EVAL_PROFILE_JSON = '{"diet":"veg","allergens":[],"city":"Hyderabad","budget":1000}'
npm run mcp:smoke
~~~~

The smoke script provisions an evaluation token, discovers the eight tools, searches a compliant restaurant, adds a compatible dish, previews and places an order through the MCP endpoint, tracks it, and cancels it if still eligible.
