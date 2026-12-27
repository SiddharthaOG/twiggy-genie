const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const PORT = Number(process.env.UI_TEST_PORT || 3097);
const DISABLED_PORT = Number(process.env.UI_TEST_DISABLED_PORT || 3096);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const SHOTS_DIR = path.join(process.cwd(), "tmp-final-ui-verification", "coverage-pass-2");

function makeCartView(items, opts = {}) {
  const subtotal = items.reduce((sum, item) => sum + item.quantity * item.unit_price, 0);
  const deliveryFee = items.length ? 35 : 0;
  return {
    cart: {
      id: items.length ? "cart_mock_1" : null,
      restaurant_id: items.length ? "rest_mock_1" : null,
      restaurant: items.length ? { id: "rest_mock_1", name: "Deccan Hearth", cuisine: "North Indian" } : null,
      items,
      subtotal,
      delivery_fee: deliveryFee,
      total: subtotal + deliveryFee
    },
    effective_constraints: { diet: "vegetarian", exclude_allergens: ["peanuts"] },
    is_orderable: opts.isOrderable ?? items.length > 0
  };
}

const SAMPLE_DISH = {
  dish_id: "dish_paneer_1",
  name: "Smoked Paneer Tikka",
  quantity: 1,
  unit_price: 265,
  allergens: [],
  veg_type: "veg",
  veg: true,
  jain_friendly: false
};

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Server did not start on ${url} within ${timeoutMs}ms`);
}

function killServer(proc) {
  if (!proc || proc.killed) return;
  try {
    proc.kill("SIGTERM");
  } catch {}
}

async function verifyHarnessDisabledReturns404() {
  const env = { ...process.env };
  delete env.TWIGGY_UI_HARNESS;
  const server = spawn(
    process.execPath,
    [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-p", String(DISABLED_PORT), "-H", "127.0.0.1"],
    { stdio: "pipe", env }
  );
  try {
    await waitForServer(`http://127.0.0.1:${DISABLED_PORT}/`);
    const cartRes = await fetch(`http://127.0.0.1:${DISABLED_PORT}/ui-harness/cart`);
    const orderRes = await fetch(`http://127.0.0.1:${DISABLED_PORT}/ui-harness/order`);
    assert.equal(cartRes.status, 404, "Expected /ui-harness/cart to return 404 without TWIGGY_UI_HARNESS=1");
    assert.equal(orderRes.status, 404, "Expected /ui-harness/order to return 404 without TWIGGY_UI_HARNESS=1");
    return { cartStatus: cartRes.status, orderStatus: orderRes.status };
  } finally {
    killServer(server);
  }
}

async function runCartSuite(browser, report) {
  for (const vp of [
    { name: "390x844", width: 390, height: 844 },
    { name: "360x800", width: 360, height: 800 }
  ]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await ctx.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    const failedNetwork = [];
    const patchPayloads = [];
    let currentItems = [{ ...SAMPLE_DISH, quantity: 1 }];
    let failNextPatch = false;
    let patchCount = 0;

    page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("requestfailed", (req) => failedNetwork.push(`${req.method()} ${req.url()}`));

    await page.route("**/api/cart", async (route) => {
      const method = route.request().method();
      if (method === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(makeCartView(currentItems))
        });
        return;
      }
      if (method === "PATCH") {
        patchCount += 1;
        const body = route.request().postDataJSON();
        patchPayloads.push(body);
        if (failNextPatch) {
          failNextPatch = false;
          await route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ error: { code: "PATCH_FAILED", message: "Simulated cart failure" } })
          });
          return;
        }
        if (body.mode === "remove") {
          currentItems = currentItems.filter((item) => item.dish_id !== body.dish_id);
        } else {
          currentItems = currentItems.map((item) =>
            item.dish_id === body.dish_id ? { ...item, quantity: body.quantity } : item
          );
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(makeCartView(currentItems))
        });
        return;
      }
      await route.abort();
    });

    await page.goto(`${BASE_URL}/ui-harness/cart`, { waitUntil: "networkidle" });
    await page.waitForSelector('button[aria-controls="tw-basket-panel"]', { state: "visible" });

    // Set pre-existing body overflow and background aria-hidden to verify verbatim restoration
    await page.evaluate(() => {
      document.body.style.overflow = "auto";
      document.querySelector("main > div")?.setAttribute("aria-hidden", "false");
    });

    const trigger = page.locator('button[aria-controls="tw-basket-panel"]');
    await trigger.focus();
    await trigger.click();
    await page.waitForSelector("#tw-basket-panel[role='dialog']", { state: "visible" });
    await page.waitForFunction(() => {
      const panel = document.querySelector("#tw-basket-panel");
      return Boolean(panel?.contains(document.activeElement) && document.activeElement?.getAttribute("aria-label") === "Close basket");
    });

    // Verify full initial content (restaurant, cuisine, dish name, subtotal, total)
    const sheetText = await page.locator("#tw-basket-panel").textContent();
    assert.match(sheetText || "", /Deccan Hearth/);
    assert.match(sheetText || "", /North Indian/);
    assert.match(sheetText || "", /Smoked Paneer Tikka/);
    assert.match(sheetText || "", /₹265/);
    assert.match(sheetText || "", /₹300/);

    // Verify focus, overflow, inert
    const openState = await page.evaluate(() => {
      const panel = document.querySelector("#tw-basket-panel");
      const closeBtn = panel?.querySelector('button[aria-label="Close basket"]');
      const bgHeader = document.querySelector("main > div");
      return {
        focusIsClose: document.activeElement === closeBtn,
        overflow: document.body.style.overflow,
        bgInert: Boolean(bgHeader?.inert),
        bgAriaHidden: bgHeader?.getAttribute("aria-hidden"),
        sheetOverflowX: document.documentElement.scrollWidth > window.innerWidth + 1
      };
    });
    assert.equal(openState.focusIsClose, true);
    assert.equal(openState.overflow, "hidden");
    assert.equal(openState.bgInert, true);
    assert.equal(openState.bgAriaHidden, "true");
    assert.equal(openState.sheetOverflowX, false);

    // 1. Close via visible close button restores prior overflow ("auto") & aria-hidden ("false")
    await page.locator('#tw-basket-panel button[aria-label="Close basket"]').click();
    await page.waitForSelector("#tw-basket-panel[role='dialog']", { state: "detached" });
    const afterCloseBtn = await page.evaluate(() => ({
      triggerFocused: document.activeElement?.getAttribute("aria-controls") === "tw-basket-panel",
      overflow: document.body.style.overflow,
      bgInert: Boolean(document.querySelector("main > div")?.inert),
      bgAriaHidden: document.querySelector("main > div")?.getAttribute("aria-hidden")
    }));
    assert.equal(afterCloseBtn.triggerFocused, true, "Close button must restore focus to trigger");
    assert.equal(afterCloseBtn.overflow, "auto", "Must restore prior body overflow 'auto'");
    assert.equal(afterCloseBtn.bgInert, false);
    assert.equal(afterCloseBtn.bgAriaHidden, "false", "Must restore prior aria-hidden 'false'");

    // 2. Close via backdrop click restores focus, overflow, and inert
    await trigger.click();
    await page.waitForSelector("#tw-basket-panel[role='dialog']", { state: "visible" });
    await page.waitForFunction(() => {
      const panel = document.querySelector("#tw-basket-panel");
      return Boolean(panel?.contains(document.activeElement) && document.activeElement?.getAttribute("aria-label") === "Close basket");
    });
    await page.locator(".tw-mobile-cart-overlay").click({ position: { x: 10, y: 10 } });
    await page.waitForSelector("#tw-basket-panel[role='dialog']", { state: "detached" });
    const afterBackdrop = await page.evaluate(() => ({
      triggerFocused: document.activeElement?.getAttribute("aria-controls") === "tw-basket-panel",
      overflow: document.body.style.overflow,
      bgInert: Boolean(document.querySelector("main > div")?.inert)
    }));
    assert.equal(afterBackdrop.triggerFocused, true, "Backdrop click must restore focus to trigger");
    assert.equal(afterBackdrop.overflow, "auto");
    assert.equal(afterBackdrop.bgInert, false);

    // Re-open for remaining checks
    await trigger.click();
    await page.waitForSelector("#tw-basket-panel[role='dialog']", { state: "visible" });
    await page.waitForFunction(() => {
      const panel = document.querySelector("#tw-basket-panel");
      return Boolean(panel?.contains(document.activeElement) && document.activeElement?.getAttribute("aria-label") === "Close basket");
    });

    // Trap wrap check
    await page.keyboard.press("Shift+Tab");
    assert.match((await page.evaluate(() => document.activeElement?.textContent?.trim())) || "", /Preview order/);
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Close basket");

    // Increment 1 -> 2
    await page.locator('button[aria-label="Increase Smoked Paneer Tikka"]').click();
    await page.waitForFunction(() => document.querySelector("#tw-basket-panel .tabular-nums")?.textContent?.trim() === "2");
    assert.deepEqual(patchPayloads[patchPayloads.length - 1], { dish_id: "dish_paneer_1", quantity: 2, mode: "set" });

    // Error persistence + explicit Dismiss (no unintended PATCH, cart intact)
    failNextPatch = true;
    await page.locator('button[aria-label="Increase Smoked Paneer Tikka"]').click();
    const banner = page.locator('[data-testid="cart-error-banner"]');
    await banner.waitFor({ state: "visible" });
    const patchesBeforeDismiss = patchCount;
    await banner.locator('button[aria-label="Dismiss cart error"]').click();
    await banner.waitFor({ state: "hidden" });
    assert.equal(patchCount, patchesBeforeDismiss, "Dismiss must not issue an unintended PATCH");
    assert.match((await page.locator("#tw-basket-panel").textContent()) || "", /Smoked Paneer Tikka/);

    // Error again + background focus GET does not erase + Retry succeeds
    failNextPatch = true;
    await page.locator('button[aria-label="Increase Smoked Paneer Tikka"]').click();
    await banner.waitFor({ state: "visible" });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForTimeout(200);
    assert.equal(await banner.isVisible(), true);
    await banner.locator('button:has-text("Retry")').click();
    await banner.waitFor({ state: "hidden" });
    assert.deepEqual(patchPayloads[patchPayloads.length - 1], { dish_id: "dish_paneer_1", quantity: 3, mode: "set" });

    // 7. refreshSignal update while sheet is open keeps sheet mounted and preserves focus
    const incBtn = page.locator('button[aria-label="Increase Smoked Paneer Tikka"]');
    await incBtn.focus();
    await page.evaluate(() => {
      document.querySelector('[data-testid="harness-bump-refresh"]')?.click();
    });
    await page.waitForTimeout(200);
    assert.equal(await page.locator("#tw-basket-panel[role='dialog']").isVisible(), true);
    assert.equal(
      await page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
      "Increase Smoked Paneer Tikka",
      "refreshSignal must not steal focus or remount CartPanel"
    );

    // 5. Preview order callback fires once and closes sheet
    await page.locator('button:has-text("Preview order")').click();
    await page.waitForSelector("#tw-basket-panel[role='dialog']", { state: "detached" });
    assert.equal(await page.locator('[data-testid="harness-preview-count"]').textContent(), "Previews: 1");

    // Re-open, decrement to 0 -> remove payload omits quantity
    await trigger.click();
    await page.waitForSelector("#tw-basket-panel[role='dialog']", { state: "visible" });
    await page.waitForFunction(() => {
      const panel = document.querySelector("#tw-basket-panel");
      return Boolean(panel?.contains(document.activeElement) && document.activeElement?.getAttribute("aria-label") === "Close basket");
    });
    await page.locator('button[aria-label="Decrease Smoked Paneer Tikka"]').click();
    await page.waitForTimeout(150);
    await page.locator('button[aria-label="Decrease Smoked Paneer Tikka"]').click();
    await page.waitForTimeout(150);
    await page.locator('button[aria-label="Decrease Smoked Paneer Tikka"]').click();
    await page.waitForFunction(() => document.querySelector("#tw-basket-panel")?.textContent?.includes("Your basket is waiting"));
    const removePayload = patchPayloads[patchPayloads.length - 1];
    assert.deepEqual(removePayload, { dish_id: "dish_paneer_1", mode: "remove" });
    assert.equal("quantity" in removePayload, false);

    // 6. Preview button disabled for empty cart
    assert.equal(await page.locator('button:has-text("Preview order")').isDisabled(), true);

    // Escape closes
    await page.keyboard.press("Escape");
    await page.waitForSelector("#tw-basket-panel[role='dialog']", { state: "detached" });

    if (vp.width === 390) {
      await page.screenshot({ path: path.join(SHOTS_DIR, "cart-after-coverage-390.png"), fullPage: false });
    }

    report.cart[vp.name] = {
      openState,
      afterCloseBtn,
      afterBackdrop,
      patchCount,
      removePayload,
      previewCountText: "Previews: 1",
      emptyPreviewDisabled: true,
      consoleErrors: consoleErrors.filter((e) => !e.includes("500")),
      pageErrors,
      failedNetwork
    };
    await ctx.close();
  }
}

async function runCartEdgeCases(browser, report) {
  // 6b. Preview disabled when is_orderable=false
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.route("**/api/cart", (route) => route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(makeCartView([{ ...SAMPLE_DISH, quantity: 1 }], { isOrderable: false }))
    }));
    await page.goto(`${BASE_URL}/ui-harness/cart`, { waitUntil: "networkidle" });
    await page.locator('button[aria-controls="tw-basket-panel"]').click();
    await page.waitForSelector("#tw-basket-panel[role='dialog']", { state: "visible" });
    await page.waitForFunction(() => {
      const panel = document.querySelector("#tw-basket-panel");
      return Boolean(panel?.contains(document.activeElement) && document.activeElement?.getAttribute("aria-label") === "Close basket");
    });
    assert.equal(await page.locator('button:has-text("Preview order")').isDisabled(), true);
    report.cartEdgeCases.nonOrderablePreviewDisabled = true;
    await ctx.close();
  }

  // 8 & 9. Stale deferred GET started BEFORE PATCH must NOT overwrite newer cart state
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    let getCount = 0;
    let releaseDeferredGet = null;
    const deferredGetPromise = new Promise((resolve) => { releaseDeferredGet = resolve; });

    await page.route("**/api/cart", async (route) => {
      const method = route.request().method();
      if (method === "GET") {
        getCount += 1;
        if (getCount === 2) {
          // Hold this GET until AFTER the PATCH finishes
          await deferredGetPromise;
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(makeCartView([{ ...SAMPLE_DISH, quantity: 1 }]))
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(makeCartView([{ ...SAMPLE_DISH, quantity: 1 }]))
        });
        return;
      }
      if (method === "PATCH") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(makeCartView([{ ...SAMPLE_DISH, quantity: 2 }]))
        });
        return;
      }
      await route.abort();
    });

    await page.goto(`${BASE_URL}/ui-harness/cart`, { waitUntil: "networkidle" });
    await page.locator('button[aria-controls="tw-basket-panel"]').click();
    await page.waitForSelector("#tw-basket-panel[role='dialog']", { state: "visible" });
    await page.waitForFunction(() => {
      const panel = document.querySelector("#tw-basket-panel");
      return Boolean(panel?.contains(document.activeElement) && document.activeElement?.getAttribute("aria-label") === "Close basket");
    });

    // Start deferred GET #2 via focus event
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForTimeout(80);
    // Start & complete PATCH 1 -> 2 while GET #2 is still deferred
    await page.locator('button[aria-label="Increase Smoked Paneer Tikka"]').click();
    await page.waitForFunction(() => document.querySelector("#tw-basket-panel .tabular-nums")?.textContent?.trim() === "2");
    // Now release the stale GET #2 returning quantity 1
    releaseDeferredGet();
    await page.waitForTimeout(250);
    const qtyAfterStaleGet = await page.evaluate(() =>
      document.querySelector("#tw-basket-panel .tabular-nums")?.textContent?.trim()
    );
    assert.equal(qtyAfterStaleGet, "2", "Stale deferred GET must NOT overwrite quantity 2 back to 1");
    report.cartEdgeCases.staleDeferredGetIgnored = true;
    await ctx.close();
  }

  // 10. Max quantity boundary (20) clamps PATCH payload to 20
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const payloads = [];
    await page.route("**/api/cart", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(makeCartView([{ ...SAMPLE_DISH, quantity: 20 }]))
        });
        return;
      }
      const body = route.request().postDataJSON();
      payloads.push(body);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(makeCartView([{ ...SAMPLE_DISH, quantity: body.quantity }]))
      });
    });
    await page.goto(`${BASE_URL}/ui-harness/cart`, { waitUntil: "networkidle" });
    await page.locator('button[aria-controls="tw-basket-panel"]').click();
    await page.waitForSelector("#tw-basket-panel[role='dialog']", { state: "visible" });
    await page.waitForFunction(() => {
      const panel = document.querySelector("#tw-basket-panel");
      return Boolean(panel?.contains(document.activeElement) && document.activeElement?.getAttribute("aria-label") === "Close basket");
    });
    await page.locator('button[aria-label="Increase Smoked Paneer Tikka"]').click();
    await page.waitForTimeout(200);
    assert.deepEqual(payloads[0], { dish_id: "dish_paneer_1", quantity: 20, mode: "set" });
    report.cartEdgeCases.maxQtyClampedPayload = payloads[0];
    await ctx.close();
  }

  // 13. Reduced-motion usability
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.route("**/api/cart", (route) => route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(makeCartView([{ ...SAMPLE_DISH, quantity: 1 }]))
    }));
    await page.goto(`${BASE_URL}/ui-harness/cart`, { waitUntil: "networkidle" });
    await page.locator('button[aria-controls="tw-basket-panel"]').click();
    await page.waitForSelector("#tw-basket-panel[role='dialog']", { state: "visible" });
    await page.waitForFunction(() => {
      const panel = document.querySelector("#tw-basket-panel");
      return Boolean(panel?.contains(document.activeElement) && document.activeElement?.getAttribute("aria-label") === "Close basket");
    });
    await page.screenshot({ path: path.join(SHOTS_DIR, "cart-reduced-motion-390.png"), fullPage: false });
    await page.keyboard.press("Escape");
    await page.waitForSelector("#tw-basket-panel[role='dialog']", { state: "detached" });
    assert.equal(
      await page.evaluate(() => document.activeElement?.getAttribute("aria-controls")),
      "tw-basket-panel"
    );
    report.cartEdgeCases.reducedMotionUsable = true;
    await ctx.close();
  }
}

async function runOrderEdgeCases(browser, report) {
  // 1-5. Rapid double submit, 10s polling during confirm/error, network abort, keyboard flow
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.clock.install();

    let getCalls = 0;
    let deleteCalls = 0;
    let releaseFirstDelete = null;
    const firstDeleteGate = new Promise((resolve) => { releaseFirstDelete = resolve; });
    let deleteMode = "gate_then_abort";
    let status = "PLACED";
    let canCancel = true;

    await page.route("**/api/orders/ord-mock-1", async (route) => {
      const method = route.request().method();
      if (method === "GET") {
        getCalls += 1;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            order_id: "ord-mock-1",
            status,
            placed_at: "2026-12-25T16:00:00.000Z",
            total: 300,
            items: [{ name: "Smoked Paneer Tikka", quantity: 1, unit_price: 265 }],
            eta_minutes: canCancel ? 24 : null,
            can_cancel: canCancel,
            timeline: [{ status: "PLACED", at: "2026-12-25T16:00:00.000Z" }],
            restaurant: { name: "Deccan Hearth" }
          })
        });
        return;
      }
      if (method === "DELETE") {
        deleteCalls += 1;
        if (deleteMode === "gate_then_abort") {
          await firstDeleteGate;
          await route.abort("failed");
          return;
        }
        status = "CANCELLED";
        canCancel = false;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ order_id: "ord-mock-1", status: "CANCELLED" })
        });
        return;
      }
      await route.abort();
    });

    await page.goto(`${BASE_URL}/ui-harness/order`, { waitUntil: "networkidle" });
    await page.waitForSelector('[data-testid="cancel-order"]', { state: "visible" });

    // Keyboard: focus Cancel?, press Enter -> opens confirmation; Tab -> Keep order -> Enter aborts
    await page.locator('[data-testid="cancel-order"]').focus();
    await page.keyboard.press("Enter");
    await page.waitForSelector('[data-testid="confirm-cancel-order"]', { state: "visible" });

    // 2. Simulate 10s polling refresh while confirmation is open
    const getsBeforePoll = getCalls;
    const pollWhileConfirm = page.waitForResponse(
      (res) => res.url().includes("/api/orders/ord-mock-1") && res.request().method() === "GET"
    );
    await page.clock.runFor(10500);
    await pollWhileConfirm;
    assert.ok(getCalls > getsBeforePoll, "10s polling GET should have fired");
    assert.equal(await page.locator('[data-testid="confirm-cancel-order"]').isVisible(), true, "Polling must not close confirmation");

    await page.locator('[data-testid="abort-cancel-order"]').focus();
    await page.keyboard.press("Enter");
    await page.waitForSelector('[data-testid="cancel-order"]', { state: "visible" });
    assert.equal(deleteCalls, 0);

    // 1. Rapid double-click on Yes, cancel while first DELETE is pending -> exactly 1 DELETE
    await page.locator('[data-testid="cancel-order"]').click();
    const confirmBtn = page.locator('[data-testid="confirm-cancel-order"]');
    await confirmBtn.click();
    await confirmBtn.click({ force: true });
    await page.waitForTimeout(100);
    assert.equal(deleteCalls, 1, "Rapid double submit must issue only ONE in-flight DELETE");

    // 4. Release first DELETE as network-level abort failure
    releaseFirstDelete();
    const alert = page.locator('aside p[role="alert"]');
    await alert.waitFor({ state: "visible" });
    const errText = await alert.textContent();
    assert.ok(errText && errText.length > 0, "Network failure must display understandable error");
    await page.screenshot({ path: path.join(SHOTS_DIR, "order-network-error.png"), fullPage: false });

    // 3. Simulate 10s polling refresh while error is visible -> error must remain visible
    const getsBeforeErrorPoll = getCalls;
    const pollWhileError = page.waitForResponse(
      (res) => res.url().includes("/api/orders/ord-mock-1") && res.request().method() === "GET"
    );
    await page.clock.runFor(10500);
    await pollWhileError;
    assert.ok(getCalls > getsBeforeErrorPoll, "10s polling GET during error should have fired");
    assert.equal(await alert.isVisible(), true, "10s polling must not silently erase cancellation error");

    // Retry succeeds
    deleteMode = "ok";
    await confirmBtn.click();
    await page.waitForFunction(() => document.querySelector('[data-testid="order-status"]')?.textContent?.trim() === "CANCELLED");
    assert.equal(deleteCalls, 2);
    assert.equal(await page.locator('[data-testid="cancel-order"]').count(), 0);

    report.orderEdgeCases = {
      mocked: true,
      rapidDoubleSubmitDeleteCount: 1,
      pollingKeptConfirmOpen: true,
      pollingKeptErrorVisible: true,
      networkAbortRecovered: true,
      finalStatus: "CANCELLED"
    };
    await ctx.close();
  }

  // 6. Non-cancellable order never exposes cancel controls
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.route("**/api/orders/ord-mock-1", (route) => route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        order_id: "ord-mock-1",
        status: "PREPARING",
        placed_at: "2026-12-25T16:00:00.000Z",
        total: 300,
        items: [{ name: "Smoked Paneer Tikka", quantity: 1, unit_price: 265 }],
        eta_minutes: 15,
        can_cancel: false,
        timeline: [{ status: "PLACED", at: "2026-12-25T16:00:00.000Z" }],
        restaurant: { name: "Deccan Hearth" }
      })
    }));
    await page.goto(`${BASE_URL}/ui-harness/order`, { waitUntil: "networkidle" });
    await page.waitForSelector('[data-testid="order-status"]', { state: "visible" });
    assert.equal(await page.locator('[data-testid="cancel-order"]').count(), 0);
    assert.equal(await page.locator('[data-testid="confirm-cancel-order"]').count(), 0);
    report.orderEdgeCases.nonCancellableHidesControls = true;
    await ctx.close();
  }
}

(async () => {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const report = { harnessDisabled: {}, cart: {}, cartEdgeCases: {}, orderEdgeCases: {} };
  report.harnessDisabled = await verifyHarnessDisabledReturns404();

  const server = spawn(
    process.execPath,
    [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      stdio: "pipe",
      env: { ...process.env, TWIGGY_UI_HARNESS: "1" }
    }
  );
  let browser;
  try {
    await waitForServer(BASE_URL);
    browser = await chromium.launch({ headless: true });
    await runCartSuite(browser, report);
    await runCartEdgeCases(browser, report);
    await runOrderEdgeCases(browser, report);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    if (browser) await browser.close();
    killServer(server);
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
