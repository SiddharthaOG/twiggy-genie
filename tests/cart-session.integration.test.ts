import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import path from "node:path";
import test from "node:test";
import { config as loadDotEnv } from "dotenv";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "../src/server/db/client";
import { dishes, restaurants, users } from "../src/server/db/schema";
import { mintShortLivedMcpToken } from "../src/server/auth/bearer";
import { restaurantIsOpenNow } from "../src/server/db/dataset-map";

loadDotEnv({ path: path.resolve(process.cwd(), ".env.local") });

async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not allocate a local test port.");
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

async function waitForApp(baseUrl: string, child: ChildProcess, getStderr: () => string): Promise<void> {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (child.exitCode !== null) throw new Error("Next.js exited early: " + getStderr().slice(-4000));
    try {
      const response = await fetch(baseUrl + "/api/cart", { signal: AbortSignal.timeout(3000) });
      if (response.status === 401) return;
    } catch { /* Next.js is still booting. */ }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Next.js did not become ready. " + getStderr().slice(-4000));
}

async function createUser(baseUrl: string, suffix: string): Promise<{ id: string; cookie: string }> {
  const response = await fetch(baseUrl + "/api/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Cart Session Integration",
      email: "cart-session-" + Date.now() + "-" + suffix + "@example.test",
      password: "TwiggySessionTest!2026#",
      city: "Hyderabad",
      diet: "veg",
      allergens: ["peanuts"],
      budget: 500
    })
  });
  assert.equal(response.status, 201, "Synthetic signup must succeed.");
  const body = await response.json() as { user?: { id?: string } };
  const setCookie = response.headers.get("set-cookie");
  assert.ok(body.user?.id, "Signup must return the user ID.");
  if (!setCookie?.startsWith("twiggy_session=")) throw new Error("Signup did not set the session cookie.");
  return { id: body.user.id, cookie: setCookie.split(";")[0] };
}

function parseRpc(raw: string): Record<string, any> {
  try { return JSON.parse(raw) as Record<string, any>; }
  catch {
    const events = raw.split(/\r?\n/).filter((line) => line.startsWith("data:"));
    assert.ok(events.length > 0, "MCP response must contain JSON or an SSE data event.");
    return JSON.parse(events[events.length - 1].slice(5).trim()) as Record<string, any>;
  }
}

test("MCP add_to_cart is visible to the matching session and isolated from another user", {
  skip: !process.env.DATABASE_URL,
  timeout: 180_000
}, async () => {
  const userIds: string[] = [];
  let child: ChildProcess | undefined;
  let stderr = "";
  try {
    const port = await freePort();
    const baseUrl = "http://127.0.0.1:" + port;
    const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
    child = spawn(process.execPath, [nextBin, "dev", "--hostname", "127.0.0.1", "--port", String(port)], {
      cwd: process.cwd(),
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
      stdio: ["ignore", "ignore", "pipe"]
    });
    child.stderr?.on("data", (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-12000); });
    await waitForApp(baseUrl, child, () => stderr);

    const owner = await createUser(baseUrl, "owner");
    userIds.push(owner.id);
    const other = await createUser(baseUrl, "other");
    userIds.push(other.id);

    const candidates = await getDb().select({
      id: dishes.id, price: dishes.price, vegType: dishes.vegType, allergens: dishes.allergens,
      restaurantOpen: restaurants.isOpen, openHours: restaurants.openHours
    }).from(dishes).innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(restaurants.city, "Hyderabad"));
    const dish = candidates.find((item) =>
      item.vegType === "veg" && item.price <= 500 &&
      !item.allergens.some((allergen) => allergen.toLowerCase() === "peanuts") &&
      restaurantIsOpenNow({ is_open: item.restaurantOpen, open_hours: item.openHours })
    );
    assert.ok(dish, "Seed data must include an open, vegetarian, peanut-free Hyderabad dish under ₹500.");

    const bearer = await mintShortLivedMcpToken(owner.id, 300);
    const protocolVersion = "2025-03-26";
    let sessionId: string | null = null;
    async function rpc(id: number, method: string, params: Record<string, unknown>) {
      const headers: Record<string, string> = {
        Authorization: "Bearer " + bearer,
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json"
      };
      if (method !== "initialize") headers["MCP-Protocol-Version"] = protocolVersion;
      if (sessionId) headers["Mcp-Session-Id"] = sessionId;
      const response = await fetch(baseUrl + "/mcp", {
        method: "POST", headers,
        body: JSON.stringify({ jsonrpc: "2.0", id, method, params })
      });
      const raw = await response.text();
      assert.ok(response.ok, "MCP " + method + " returned HTTP " + response.status + ": " + raw.slice(0, 1000));
      sessionId = response.headers.get("mcp-session-id") ?? sessionId;
      return parseRpc(raw);
    }

    const init = await rpc(1, "initialize", {
      protocolVersion, capabilities: {},
      clientInfo: { name: "twiggy-cart-session-test", version: "1.0.0" }
    });
    assert.ok(init.result?.protocolVersion, "MCP initialization must negotiate a protocol version.");

    const call = await rpc(2, "tools/call", {
      name: "add_to_cart", arguments: { dish_id: dish.id, quantity: 1 }
    });
    const result = call.result;
    assert.ok(result && !result.isError, "Bearer-authenticated add_to_cart must succeed.");
    const cartResult = result.structuredContent ?? JSON.parse(result.content?.[0]?.text ?? "{}");
    const added = cartResult.cart?.items?.find((item: { dish_id: string }) => item.dish_id === dish.id);
    assert.ok(added, "MCP tool result must contain the requested dish.");
    assert.equal(added.quantity, 1);
    assert.equal(added.unit_price, dish.price);

    const ownerResponse = await fetch(baseUrl + "/api/cart", {
      headers: { Cookie: owner.cookie, "Cache-Control": "no-cache" }
    });
    assert.equal(ownerResponse.status, 200, "Owner session must read the cart.");
    const ownerCart = await ownerResponse.json() as { cart?: { items?: Array<{ dish_id: string; quantity: number; unit_price: number }> } };
    const ownerItem = ownerCart.cart?.items?.find((item) => item.dish_id === dish.id);
    assert.ok(ownerItem, "Cookie-authenticated GET /api/cart must see the MCP-added dish.");
    assert.equal(ownerItem.quantity, 1);
    assert.equal(ownerItem.unit_price, dish.price);

    const otherResponse = await fetch(baseUrl + "/api/cart", {
      headers: { Cookie: other.cookie, "Cache-Control": "no-cache" }
    });
    assert.equal(otherResponse.status, 200, "Second user's session must be valid.");
    const otherCart = await otherResponse.json() as { cart?: { items?: unknown[] } };
    assert.equal(otherCart.cart?.items?.length ?? -1, 0, "A second user must not see the first user's cart.");
  } finally {
    if (child && child.exitCode === null) {
      child.kill();
      await Promise.race([
        once(child, "exit").then(() => undefined),
        new Promise((resolve) => setTimeout(resolve, 5000))
      ]);
    }
    if (userIds.length) await getDb().delete(users).where(inArray(users.id, userIds));
  }
});
