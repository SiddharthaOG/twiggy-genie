import { config } from "dotenv";
config({ path: [".env.local", ".env"] });
import { createMCPClient } from "@ai-sdk/mcp";
import { z } from "zod";

const appUrl = process.env.APP_URL ?? "http://localhost:3000";
const profileSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()),
  city: z.string(),
  budget: z.number().int().nonnegative()
});
const profile = profileSchema.parse(JSON.parse(process.env.EVAL_PROFILE_JSON ?? JSON.stringify({
  diet: "veg", allergens: [], city: "Hyderabad", budget: 1000
})));

type Result = { isError?: boolean; content: Array<{ type: string; text?: string }>; structuredContent?: unknown };

function parse<T>(result: Result): T {
  if (result.structuredContent) return result.structuredContent as T;
  const part = result.content.find(item => item.type === "text" && item.text);
  if (!part?.text) return {} as T;
  try { return JSON.parse(part.text) as T; }
  catch { return { message: part.text } as T; }
}
function assertSuccess<T>(result: Result): T {
  const value = parse<T>(result);
  if (result.isError) throw new Error("MCP tool returned an error: " + JSON.stringify(value));
  return value;
}

async function main() {
  const tokenResponse = await fetch(new URL("/api/eval/token", appUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile)
  });
  if (!tokenResponse.ok) throw new Error("Evaluation token provisioning failed: " + await tokenResponse.text());
  const { token } = await tokenResponse.json() as { token: string };

  const client = await createMCPClient({
    transport: {
      type: "http",
      url: new URL("/mcp", appUrl).toString(),
      headers: { Authorization: "Bearer " + token }
    },
    protocolVersionDiscovery: true
  });
  try {
    const tools = await client.tools();
    const required = [
      "search_restaurants", "get_menu", "add_to_cart", "view_cart",
      "preview_order", "place_order", "track_order", "cancel_order"
    ];
    const missing = required.filter(name => !(name in tools));
    if (missing.length) throw new Error("Missing MCP tools: " + missing.join(", "));

    const found = assertSuccess<{ restaurants: Array<{ id: string }> }>(await client.callTool({
      name: "search_restaurants",
      arguments: {
        city: profile.city, open_now: true, limit: 10,
        constraints: { diet: profile.diet, exclude_allergens: profile.allergens }
      }
    }) as unknown as Result);
    if (!found.restaurants.length) throw new Error("No eligible open restaurants for smoke profile.");

    const menu = assertSuccess<{ dishes: Array<{ id: string; compatible_with_profile: boolean }> }>(
      await client.callTool({
        name: "get_menu",
        arguments: {
          restaurant_id: found.restaurants[0].id,
          constraints: { diet: profile.diet, exclude_allergens: profile.allergens }
        }
      }) as unknown as Result
    );
    const dish = menu.dishes.find(item => item.compatible_with_profile);
    if (!dish) throw new Error("No profile-compatible dish in the first restaurant.");

    assertSuccess(await client.callTool({
      name: "add_to_cart",
      arguments: {
        dish_id: dish.id, quantity: 1, mode: "add",
        constraints: {
          diet: profile.diet, exclude_allergens: profile.allergens,
          max_total: profile.budget
        }
      }
    }) as unknown as Result);
    assertSuccess(await client.callTool({ name: "view_cart", arguments: {} }) as unknown as Result);

    const preview = assertSuccess<{ confirmation_id: string }>(await client.callTool({
      name: "preview_order",
      arguments: {
        constraints: {
          diet: profile.diet, exclude_allergens: profile.allergens,
          max_total: profile.budget
        }
      }
    }) as unknown as Result);

    let placedResult = await client.callTool({
      name: "place_order",
      arguments: { confirmation_id: preview.confirmation_id, confirm_high_value: true }
    }) as unknown as Result;

    if (placedResult.isError) {
      const initialError = JSON.stringify(parse<unknown>(placedResult));
      if (!initialError.includes("BUDGET_RECONFIRM_REQUIRED")) {
        throw new Error("Order placement failed: " + initialError);
      }
      placedResult = await client.callTool({
        name: "place_order",
        arguments: { confirmation_id: preview.confirmation_id, confirm_high_value: true }
      }) as unknown as Result;
    }

    const placed = assertSuccess<{ order: { id: string } }>(placedResult);
    const tracked = assertSuccess<{ status: string; can_cancel: boolean }>(await client.callTool({
      name: "track_order", arguments: { order_id: placed.order.id }
    }) as unknown as Result);

    if (tracked.can_cancel) {
      assertSuccess(await client.callTool({
        name: "cancel_order", arguments: { order_id: placed.order.id }
      }) as unknown as Result);
    }

    console.log(JSON.stringify({
      ok: true,
      endpoint: new URL("/mcp", appUrl).toString(),
      tools: required,
      restaurantId: found.restaurants[0].id,
      dishId: dish.id,
      confirmationId: preview.confirmation_id,
      orderId: placed.order.id,
      initialStatus: tracked.status
    }, null, 2));
  } finally {
    await client.close();
  }
}

main().catch(error => {
  console.error("MCP smoke test failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
