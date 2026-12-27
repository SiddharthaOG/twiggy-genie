import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import path from "node:path";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import test from "node:test";
import { chromium } from "@playwright/test";
import { config as loadDotEnv } from "dotenv";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "../src/server/db/client";
import { confirmations, conversations, dishes, restaurants, users } from "../src/server/db/schema";
import { mintShortLivedMcpToken } from "../src/server/auth/bearer";
import { restaurantIsOpenNow } from "../src/server/db/dataset-map";
import { withDbConnectionRetry } from "../src/server/db/retry";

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
  const deadline = Date.now() + 60_000;
  let lastStatus = 0;
  let lastError = "";
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error("Next.js exited early: " + getStderr().slice(-4000));
    try {
      const response = await fetch(baseUrl + "/api/cart", { signal: AbortSignal.timeout(2000) });
      lastStatus = response.status;
      if (response.status === 401) {
        console.log("CART_TEST: app ready; unauthenticated cart returned 401.");
        return;
      }
      if (response.status >= 400 && response.status < 500) {
        lastError = "Unexpected readiness status " + response.status + ": " + (await response.text()).slice(0, 300);
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Unknown readiness error.";
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Next.js readiness timed out. Last status: " + lastStatus + ". Last error: " + lastError + ". Server log: " + getStderr().slice(-4000));
}

async function createUser(baseUrl: string, suffix: string): Promise<{ id: string; cookie: string }> {
  const response = await fetch(baseUrl + "/api/auth/signup", {
    method: "POST",
    signal: AbortSignal.timeout(75_000),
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
  const responseBody = await response.clone().text();
  assert.equal(response.status, 201, "Synthetic signup must succeed. HTTP " + response.status + ": " + responseBody.slice(0, 1500));
  const body = await response.json() as { user?: { id?: string } };
  const setCookie = response.headers.get("set-cookie");
  assert.ok(body.user?.id, "Signup must return the user ID.");
  if (!setCookie?.startsWith("twiggy_session=")) throw new Error("Signup did not set the session cookie.");
  return { id: body.user.id, cookie: setCookie.split(";")[0] };
}

async function createConversation(baseUrl: string, cookie: string): Promise<string> {
  const response = await fetch(baseUrl + "/api/chat/session", {
    method: "POST",
    signal: AbortSignal.timeout(35_000),
    headers: { Cookie: cookie }
  });
  assert.equal(response.status, 200, "Each test user must receive an owned chat conversation.");
  const body = await response.json() as { conversationId?: string };
  assert.ok(body.conversationId, "Chat session response must contain the conversation ID.");
  return body.conversationId;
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
  skip: process.env.RUN_CART_ISOLATION_TESTS !== "1" || !process.env.DATABASE_URL,
  timeout: 180_000
}, async () => {
  const userIds: string[] = [];
  let child: ChildProcess | undefined;
  let stderr = "";
  let stage = "starting test server";
  try {
    const port = await freePort();
    const baseUrl = "http://127.0.0.1:" + port;
    const standaloneServer = path.join(process.cwd(), ".next", "standalone", "server.js");
    // Next standalone output intentionally omits static assets; copy them so browser tests hydrate React.
    const standaloneNextDir = path.join(process.cwd(), ".next", "standalone", ".next");
    mkdirSync(standaloneNextDir, { recursive: true });
    const staticAssets = path.join(process.cwd(), ".next", "static");
    if (existsSync(staticAssets)) cpSync(staticAssets, path.join(standaloneNextDir, "static"), { recursive: true });
    const publicAssets = path.join(process.cwd(), "public");
    if (existsSync(publicAssets)) cpSync(publicAssets, path.join(process.cwd(), ".next", "standalone", "public"), { recursive: true });
    child = spawn(process.execPath, [standaloneServer], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        APP_URL: baseUrl,
        HOSTNAME: "127.0.0.1",
        PORT: String(port),
        NEXT_TELEMETRY_DISABLED: "1"
      },
      stdio: ["ignore", "pipe", "pipe"]
    });
    child.stdout?.on("data", (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-12000); });
    child.stderr?.on("data", (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-12000); });
    console.log("CART_TEST: starting built Next.js server on " + baseUrl);
    await waitForApp(baseUrl, child, () => stderr);

    stage = "creating owner synthetic account";
    const owner = await createUser(baseUrl, "owner");
    console.log("CART_TEST: owner synthetic account created.");
    userIds.push(owner.id);
    stage = "creating second synthetic account";
    const other = await createUser(baseUrl, "other");
    userIds.push(other.id);
    console.log("CART_TEST: second synthetic account created.");
    stage = "creating two isolated conversations";
    const ownerConversationId = await createConversation(baseUrl, owner.cookie);
    const otherConversationId = await createConversation(baseUrl, other.cookie);
    console.log("CART_TEST: isolated conversations created.");

    stage = "querying Preview menu candidates";
    const candidates = await withDbConnectionRetry(() => getDb().select({
      id: dishes.id,
      restaurantId: dishes.restaurantId,
      price: dishes.price,
      vegType: dishes.vegType,
      allergens: dishes.allergens,
      restaurantOpen: restaurants.isOpen,
      openHours: restaurants.openHours
    }).from(dishes).innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(restaurants.city, "Hyderabad")));
    const orderable = candidates.filter((item) =>
      restaurantIsOpenNow({ is_open: item.restaurantOpen, open_hours: item.openHours })
    );
    const eligiblePeanutFree = orderable.filter((item) =>
      item.vegType === "veg" && item.price <= 500 &&
      !item.allergens.some((allergen) => /peanut|groundnut/i.test(allergen))
    );
    console.log("CART_TEST: candidate counts " + JSON.stringify({
      cityRows: candidates.length,
      openRows: orderable.length,
      eligiblePeanutFreeRows: eligiblePeanutFree.length,
      distinctEligibleRestaurants: new Set(eligiblePeanutFree.map(item => item.restaurantId)).size
    }));
    const dish = orderable.find((item) =>
      item.vegType === "veg" && item.price <= 500 &&
      !item.allergens.some((allergen) => /peanut|groundnut/i.test(allergen))
    );
    assert.ok(dish, "Seed data must include an open, vegetarian, peanut-free Hyderabad dish under ₹500.");
    const otherRestaurantDish = orderable.find((item) =>
      item.restaurantId !== dish.restaurantId &&
      item.vegType === "veg" && item.price <= 500 &&
      !item.allergens.some((allergen) => /peanut|groundnut/i.test(allergen))
    );
    assert.ok(otherRestaurantDish, "Seed data must include a second compatible dish from another restaurant.");
    const peanutDish = orderable.find((item) =>
      item.vegType === "veg" &&
      item.allergens.some((allergen) => /peanut|groundnut/i.test(allergen))
    );

    stage = "minting conversation-bound MCP tokens";
    const protocolVersion = "2025-03-26";
    function createRpc(bearer: string) {
      let sessionId: string | null = null;
      return async (id: number, method: string, params: Record<string, unknown>) => {
        const headers: Record<string, string> = {
          Authorization: "Bearer " + bearer,
          Accept: "application/json, text/event-stream",
          "Content-Type": "application/json"
        };
        if (method !== "initialize") headers["MCP-Protocol-Version"] = protocolVersion;
        if (sessionId) headers["Mcp-Session-Id"] = sessionId;
        const response = await fetch(baseUrl + "/mcp", {
          method: "POST", headers,
          signal: AbortSignal.timeout(20_000),
          body: JSON.stringify({ jsonrpc: "2.0", id, method, params })
        });
        const raw = await response.text();
        assert.ok(response.ok, "MCP " + method + " returned HTTP " + response.status + ": " + raw.slice(0, 1000));
        sessionId = response.headers.get("mcp-session-id") ?? sessionId;
        return parseRpc(raw);
      };
    }

    console.log("CART_TEST: compatible menu candidates selected.");
    const ownerBearer = await mintShortLivedMcpToken(owner.id, 300, ownerConversationId);
    const otherBearer = await mintShortLivedMcpToken(other.id, 300, otherConversationId);
    const ownerRpc = createRpc(ownerBearer);
    const otherRpc = createRpc(otherBearer);

    stage = "initializing both MCP sessions";
    const ownerInit = await ownerRpc(1, "initialize", {
      protocolVersion, capabilities: {},
      clientInfo: { name: "twiggy-cart-owner-test", version: "1.0.0" }
    });
    assert.ok(ownerInit.result?.protocolVersion, "Owner MCP initialization must negotiate a protocol version.");
    const otherInit = await otherRpc(1, "initialize", {
      protocolVersion, capabilities: {},
      clientInfo: { name: "twiggy-cart-isolation-test", version: "1.0.0" }
    });
    assert.ok(otherInit.result?.protocolVersion, "Second-user MCP initialization must negotiate a protocol version.");
    console.log("CART_TEST: both bearer-authenticated MCP sessions initialized.");

    stage = "MCP add_to_cart";
    const addCall = await ownerRpc(2, "tools/call", {
      name: "add_to_cart", arguments: { dish_id: dish.id, quantity: 1 }
    });
    const addResult = addCall.result;
    assert.ok(addResult && !addResult.isError, "Bearer-authenticated add_to_cart must succeed.");
    const addedPayload = addResult.structuredContent ?? JSON.parse(addResult.content?.[0]?.text ?? "{}");
    const added = addedPayload.cart?.items?.find((item: { dish_id: string }) => item.dish_id === dish.id);
    assert.ok(added, "MCP add_to_cart result must contain the exact requested dish.");
    assert.equal(added.quantity, 1);
    assert.equal(added.unit_price, dish.price);
    assert.equal(addedPayload.cart.total, dish.price, "MCP response must report the authoritative cart total.");
    console.log("CART_TEST: MCP add_to_cart returned verified dish and exact price.");

    const ownerViewCall = await ownerRpc(3, "tools/call", { name: "view_cart", arguments: {} });
    const ownerViewResult = ownerViewCall.result;
    assert.ok(ownerViewResult && !ownerViewResult.isError, "Owner MCP view_cart must succeed.");
    const ownerView = ownerViewResult.structuredContent ?? JSON.parse(ownerViewResult.content?.[0]?.text ?? "{}");
    assert.equal(ownerView.cart.items.length, 1);
    assert.equal(ownerView.cart.items[0].dish_id, dish.id);
    assert.equal(ownerView.cart.items[0].quantity, 1);
    assert.equal(ownerView.cart.items[0].unit_price, dish.price);
    assert.equal(ownerView.cart.total, dish.price);

    const ownerResponse = await fetch(baseUrl + "/api/cart", {
      signal: AbortSignal.timeout(20_000),
      headers: { Cookie: owner.cookie, "Cache-Control": "no-cache" }
    });
    assert.equal(ownerResponse.status, 200, "Owner session must read the cart.");
    const ownerCart = await ownerResponse.json() as { cart?: { items?: Array<{ dish_id: string; quantity: number; unit_price: number }>; total?: number } };
    const ownerItem = ownerCart.cart?.items?.find((item) => item.dish_id === dish.id);
    assert.ok(ownerItem, "Cookie-authenticated GET /api/cart must see the MCP-added dish.");
    assert.equal(ownerItem.quantity, 1);
    assert.equal(ownerItem.unit_price, dish.price);
    assert.equal(ownerCart.cart?.total, dish.price, "Cookie and MCP cart totals must match exactly.");
    console.log("CART_TEST: MCP and cookie cart state match.");

    const mismatchCall = await ownerRpc(4, "tools/call", {
      name: "add_to_cart", arguments: { dish_id: otherRestaurantDish.id, quantity: 1 }
    });
    const mismatchResult = mismatchCall.result;
    const mismatchPayload = mismatchResult?.structuredContent ?? JSON.parse(mismatchResult?.content?.[0]?.text ?? "{}");
    assert.equal(mismatchResult?.isError, true, "Adding a dish from a second restaurant must be rejected.");
    assert.equal(mismatchPayload.error?.code, "CART_RESTAURANT_MISMATCH");
    const afterMismatch = await ownerRpc(5, "tools/call", { name: "view_cart", arguments: {} });
    const afterMismatchPayload = afterMismatch.result?.structuredContent ?? JSON.parse(afterMismatch.result?.content?.[0]?.text ?? "{}");
    assert.equal(afterMismatchPayload.cart.total, dish.price, "Rejected cross-restaurant add must leave the cart unchanged.");
    assert.equal(afterMismatchPayload.cart.items.length, 1);

    if (peanutDish) {
      const blockedCall = await ownerRpc(6, "tools/call", {
        name: "add_to_cart", arguments: { dish_id: peanutDish.id, quantity: 1 }
      });
      const blockedResult = blockedCall.result;
      const blockedPayload = blockedResult?.structuredContent ?? JSON.parse(blockedResult?.content?.[0]?.text ?? "{}");
      assert.equal(blockedResult?.isError, true, "A peanut-containing dish must be rejected for the peanut-allergic profile.");
      assert.equal(blockedPayload.error?.code, "ALLERGEN_CONFLICT");
      const afterBlocked = await ownerRpc(7, "tools/call", { name: "view_cart", arguments: {} });
      const afterBlockedPayload = afterBlocked.result?.structuredContent ?? JSON.parse(afterBlocked.result?.content?.[0]?.text ?? "{}");
      assert.equal(afterBlockedPayload.cart.total, dish.price, "Rejected allergen add must leave the cart unchanged.");
    } else {
      console.warn("CART_ISOLATION_TEST: no open peanut-containing vegetarian Hyderabad dish was seeded; direct allergen branch skipped.");
    }

    stage = "MCP preview_order and confirmation persistence";
    const previewCall = await ownerRpc(8, "tools/call", { name: "preview_order", arguments: {} });
    const previewResult = previewCall.result;
    assert.ok(previewResult && !previewResult.isError, "MCP preview_order must succeed for the verified cart.");
    const preview = previewResult.structuredContent ?? JSON.parse(previewResult.content?.[0]?.text ?? "{}");
    assert.equal(preview.total, dish.price, "Preview amount must match the authoritative cart total.");
    assert.equal(preview.items.length, 1, "Preview must contain exactly the verified cart item.");
    assert.equal(preview.items[0].dish_id, dish.id);
    assert.equal(preview.items[0].unit_price, dish.price);
    assert.ok(preview.confirmation_id, "Preview must issue a server-owned confirmation ID.");

    const conversationResponse = await fetch(baseUrl + "/api/chat/session?id=" + encodeURIComponent(ownerConversationId), {
      signal: AbortSignal.timeout(20_000),
      headers: { Cookie: owner.cookie, "Cache-Control": "no-cache" }
    });
    assert.equal(conversationResponse.status, 200, "Owner conversation must remain readable after preview.");
    const conversation = await conversationResponse.json() as { state?: string };
    assert.ok(["AWAITING_CONFIRMATION", "AWAITING_HIGH_VALUE"].includes(conversation.state ?? ""),
      "Preview must persist the confirmation state to the owning conversation.");
    const [storedConversation] = await withDbConnectionRetry(() => getDb().select({
      id: conversations.id,
      userId: conversations.userId,
      state: conversations.state,
      pendingConfirmationId: conversations.pendingConfirmationId
    }).from(conversations).where(eq(conversations.id, ownerConversationId)).limit(1));
    assert.ok(storedConversation, "Preview must leave its owner conversation persisted.");
    assert.equal(storedConversation.userId, owner.id);
    assert.equal(storedConversation.pendingConfirmationId, preview.confirmation_id,
      "Persisted conversation confirmation ID must exactly match the MCP preview result.");
    const [storedConfirmation] = await withDbConnectionRetry(() => getDb().select({
      id: confirmations.id,
      userId: confirmations.userId,
      total: confirmations.total,
      usedAt: confirmations.usedAt
    }).from(confirmations).where(eq(confirmations.id, preview.confirmation_id)).limit(1));
    assert.ok(storedConfirmation, "Preview must persist the server-owned confirmation record.");
    assert.equal(storedConfirmation.userId, owner.id);
    assert.equal(storedConfirmation.total, dish.price);
    assert.equal(storedConfirmation.usedAt, null, "Preview confirmation must remain unused until explicit approval.");
    console.log("CART_TEST: preview and persistent confirmation verified; no order placed.");

    stage = "authenticated application Preview order API";
    const appPreviewResponse = await fetch(baseUrl + "/api/cart/preview", {
      method: "POST",
      signal: AbortSignal.timeout(35_000),
      headers: { Cookie: owner.cookie, "Content-Type": "application/json", "Cache-Control": "no-cache" },
      body: JSON.stringify({ conversationId: ownerConversationId })
    });
    const appPreviewBody = await appPreviewResponse.clone().json() as Record<string, any>;
    assert.equal(appPreviewResponse.status, 200,
      "The actual Preview order app route must return HTTP 200: " + JSON.stringify(appPreviewBody).slice(0, 1200));
    assert.ok(appPreviewBody.confirmation_id, "The app preview route must return a server-owned confirmation ID.");
    assert.equal(appPreviewBody.total, dish.price, "The app preview total must match the cart.");
    assert.equal(appPreviewBody.items?.[0]?.dish_id, dish.id, "The app preview must include the exact cart dish.");
    const appPreviewStateResponse = await fetch(baseUrl + "/api/chat/session?id=" + encodeURIComponent(ownerConversationId), {
      headers: { Cookie: owner.cookie, "Cache-Control": "no-cache" }
    });
    const appPreviewState = await appPreviewStateResponse.json() as { state?: string };
    assert.ok(["AWAITING_CONFIRMATION", "AWAITING_HIGH_VALUE"].includes(appPreviewState.state ?? ""),
      "The app preview route must persist pending confirmation state.");
    console.log("CART_TEST: authenticated Preview order route returns a visible preview and persists confirmation; no order placed.");

    stage = "browser Preview order button";
    const browser = await chromium.launch({ headless: true });
    try {
      const browserContext = await browser.newContext();
      await browserContext.addCookies([{
        name: "twiggy_session",
        value: owner.cookie.slice("twiggy_session=".length),
        domain: "127.0.0.1",
        path: "/",
        httpOnly: true,
        sameSite: "Lax"
      }]);
      await browserContext.addInitScript((conversationId: string) => {
        window.localStorage.setItem("twiggy:conversationId", conversationId);
      }, ownerConversationId);
      const page = await browserContext.newPage();
      const browserErrors: string[] = [];
      page.on("pageerror", error => browserErrors.push(error.message));
      page.on("console", message => { if (message.type() === "error") browserErrors.push(message.text()); });
      await page.goto(baseUrl + "/genie", { waitUntil: "domcontentloaded" });
      await page.getByLabel("Ask Genie what to eat").waitFor({ state: "visible", timeout: 20_000 });
      await page.waitForResponse(response =>
        response.url().endsWith("/api/cart") && response.request().method() === "GET" && response.status() === 200,
        { timeout: 20_000 }
      );
      await page.getByRole("button", { name: "Browse kitchens" }).click();
      await page.route("**/api/cart/preview", async route => {
        await new Promise(resolve => setTimeout(resolve, 500));
        await route.continue();
      });
      const previewResponsePromise = page.waitForResponse(response =>
        response.url().includes("/api/cart/preview") && response.request().method() === "POST",
        { timeout: 25_000 }
      );
      await page.getByRole("button", { name: /Preview order/i }).click();
      const loadingButton = page.getByRole("button", { name: /Preparing preview/i });
      await loadingButton.waitFor({ state: "visible", timeout: 2_000 });
      assert.equal(await loadingButton.isDisabled(), true, "Preview button must prevent duplicate requests while loading.");
      const browserPreviewResponse = await previewResponsePromise;
      assert.equal(browserPreviewResponse.status(), 200,
        "Clicking the visible Preview order button must call the authenticated preview API successfully.");
      await page.getByText("Order preview", { exact: true }).waitFor({ state: "visible", timeout: 10_000 });
      assert.equal(await page.getByRole("button", { name: "Concierge" }).getAttribute("aria-pressed"), "true",
        "Previewing from Browse kitchens must switch back to Concierge so the preview is visible.");
      assert.equal(browserErrors.length, 0, "Preview order UI must not emit browser errors: " + browserErrors.join(" | "));
      console.log("CART_TEST: real browser Preview order button click displayed the preview card; no order placed.");
      await browserContext.close();
    } finally {
      await browser.close();
    }

    const ownerOrdersResponse = await fetch(baseUrl + "/api/orders", {
      signal: AbortSignal.timeout(20_000),
      headers: { Cookie: owner.cookie, "Cache-Control": "no-cache" }
    });
    assert.equal(ownerOrdersResponse.status, 200);
    const ownerOrders = await ownerOrdersResponse.json() as { orders?: unknown[] };
    assert.equal(ownerOrders.orders?.length ?? -1, 0, "Preview must not place an order.");

    const otherView = await otherRpc(2, "tools/call", { name: "view_cart", arguments: {} });
    const otherViewResult = otherView.result;
    assert.ok(otherViewResult && !otherViewResult.isError, "Second user's MCP view_cart must succeed.");
    const otherMcpCart = otherViewResult.structuredContent ?? JSON.parse(otherViewResult.content?.[0]?.text ?? "{}");
    assert.equal(otherMcpCart.cart.items.length, 0, "Second user's MCP cart must remain empty.");
    assert.equal(otherMcpCart.cart.total, 0);

    const otherResponse = await fetch(baseUrl + "/api/cart", {
      signal: AbortSignal.timeout(20_000),
      headers: { Cookie: other.cookie, "Cache-Control": "no-cache" }
    });
    assert.equal(otherResponse.status, 200, "Second user's session must be valid.");
    const otherCart = await otherResponse.json() as { cart?: { items?: unknown[]; total?: number } };
    assert.equal(otherCart.cart?.items?.length ?? -1, 0, "A second user must not see the first user's cart.");
    assert.equal(otherCart.cart?.total, 0, "Second user's cookie cart must remain empty.");
    console.log("CART_TEST: owner/second-user isolation verified.");
  } catch (error) {
    console.error("CART_TEST_FAILED_AT:", stage);
    if (stderr.trim()) console.error("CART_TEST_SERVER_LOG:", stderr.slice(-6000));
    throw error;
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
