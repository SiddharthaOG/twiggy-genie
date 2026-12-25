const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const PORT = Number(process.env.UI_TEST_PORT || 3097);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const SHOTS_DIR = path.join(process.cwd(), "tmp-final-ui-verification");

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
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Server did not start on ${url} within ${timeoutMs}ms`);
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
    await page.waitForTimeout(300);

    // Closed state screenshot & trigger check
    const trigger = page.locator('button[aria-controls="tw-basket-panel"]');
    assert.equal(await trigger.isVisible(), true, `Cart trigger must be visible at ${vp.name}`);
    const triggerText = await trigger.textContent();
    assert.match(triggerText || "", /1 item/);
    await page.screenshot({ path: path.join(SHOTS_DIR, `cart-closed-${vp.width}.png`), fullPage: false });

    // Open cart sheet
    await trigger.focus();
    await trigger.click();
    await page.waitForSelector("#tw-basket-panel[role='dialog']", { state: "visible" });
    await page.waitForTimeout(250);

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
    assert.equal(openState.focusIsClose, true, "Focus must enter close button on open");
    assert.equal(openState.overflow, "hidden", "Body overflow must lock while sheet open");
    assert.equal(openState.bgInert, true, "Background must be inert while sheet open");
    assert.equal(openState.bgAriaHidden, "true", "Background must be aria-hidden while sheet open");
    assert.equal(openState.sheetOverflowX, false, `No horizontal overflow at ${vp.name}`);

    await page.screenshot({ path: path.join(SHOTS_DIR, `cart-open-${vp.width}.png`), fullPage: false });

    // Shift+Tab from first control wraps to last (Preview order)
    await page.keyboard.press("Shift+Tab");
    const afterShiftTab = await page.evaluate(() => ({
      inSheet: Boolean(document.querySelector("#tw-basket-panel")?.contains(document.activeElement)),
      text: document.activeElement?.textContent?.trim()
    }));
    assert.equal(afterShiftTab.inSheet, true);
    assert.match(afterShiftTab.text || "", /Preview order/);

    // Tab from last control wraps back to first (Close basket)
    await page.keyboard.press("Tab");
    const afterTabWrap = await page.evaluate(() => ({
      inSheet: Boolean(document.querySelector("#tw-basket-panel")?.contains(document.activeElement)),
      label: document.activeElement?.getAttribute("aria-label")
    }));
    assert.equal(afterTabWrap.inSheet, true);
    assert.equal(afterTabWrap.label, "Close basket");

    // Increment quantity: 1 -> 2
    await page.locator('button[aria-label="Increase Smoked Paneer Tikka"]').click();
    await page.waitForTimeout(250);
    assert.deepEqual(patchPayloads[patchPayloads.length - 1], {
      dish_id: "dish_paneer_1",
      quantity: 2,
      mode: "set"
    });

    // Fail next PATCH -> verify error persists even after background GET refresh
    failNextPatch = true;
    await page.locator('button[aria-label="Increase Smoked Paneer Tikka"]').click();
    const banner = page.locator('[data-testid="cart-error-banner"]');
    await banner.waitFor({ state: "visible", timeout: 5000 });
    assert.match((await banner.textContent()) || "", /Simulated cart failure/);

    if (vp.width === 390) {
      await page.screenshot({ path: path.join(SHOTS_DIR, `cart-error-${vp.width}.png`), fullPage: false });
    }

    // Trigger background focus refresh — error must remain visible!
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForTimeout(250);
    assert.equal(await banner.isVisible(), true, "Background GET must not erase unresolved mutation error");

    // Retry resends exact failed payload ({ dish_id, quantity: 3, mode: "set" }) and clears error
    const beforeRetry = patchCount;
    await banner.locator('button:has-text("Retry")').click();
    await banner.waitFor({ state: "hidden", timeout: 5000 });
    assert.equal(patchCount, beforeRetry + 1);
    assert.deepEqual(patchPayloads[patchPayloads.length - 1], {
      dish_id: "dish_paneer_1",
      quantity: 3,
      mode: "set"
    });

    // Decrement back to 1 then remove -> verify mode:"remove" omits quantity!
    await page.locator('button[aria-label="Decrease Smoked Paneer Tikka"]').click();
    await page.waitForTimeout(180);
    await page.locator('button[aria-label="Decrease Smoked Paneer Tikka"]').click();
    await page.waitForTimeout(180);
    await page.locator('button[aria-label="Decrease Smoked Paneer Tikka"]').click();
    await page.waitForTimeout(250);
    const removePayload = patchPayloads[patchPayloads.length - 1];
    assert.deepEqual(removePayload, { dish_id: "dish_paneer_1", mode: "remove" });
    assert.equal("quantity" in removePayload, false, "Remove payload MUST omit quantity field");

    // Escape closes and restores focus, overflow, inert
    await page.keyboard.press("Escape");
    await page.waitForTimeout(280);
    const closedState = await page.evaluate(() => {
      const panel = document.querySelector("#tw-basket-panel");
      const bgHeader = document.querySelector("main > div");
      return {
        isDialog: panel?.getAttribute("role") === "dialog",
        triggerFocused: document.activeElement?.getAttribute("aria-controls") === "tw-basket-panel",
        overflow: document.body.style.overflow,
        bgInert: Boolean(bgHeader?.inert)
      };
    });
    assert.equal(closedState.isDialog, false);
    assert.equal(closedState.triggerFocused, true, "Focus must return to trigger on Escape");
    assert.equal(closedState.overflow, "");
    assert.equal(closedState.bgInert, false);

    report.cart[vp.name] = {
      openState,
      afterShiftTab,
      afterTabWrap,
      closedState,
      patchPayloads,
      consoleErrors: consoleErrors.filter((e) => !e.includes("500")),
      pageErrors,
      failedNetwork
    };
    await ctx.close();
  }
}

async function runOrderCancellationSuite(browser, report) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const deleteCalls = [];
  let deleteAttempt = 0;
  let orderStatus = "PLACED";
  let canCancel = true;

  page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.route("**/api/orders/ord-mock-1", async (route) => {
    const method = route.request().method();
    if (method === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          order_id: "ord-mock-1",
          status: orderStatus,
          placed_at: "2026-12-25T16:00:00.000Z",
          total: 300,
          items: [{ name: "Smoked Paneer Tikka", quantity: 1, unit_price: 265 }],
          eta_minutes: orderStatus === "CANCELLED" ? null : 24,
          can_cancel: canCancel,
          timeline: orderStatus === "CANCELLED"
            ? [{ status: "PLACED", at: "2026-12-25T16:00:00.000Z" }, { status: "CANCELLED", at: "2026-12-25T16:01:00.000Z" }]
            : [{ status: "PLACED", at: "2026-12-25T16:00:00.000Z" }],
          restaurant: { name: "Deccan Hearth" }
        })
      });
      return;
    }
    if (method === "DELETE") {
      deleteAttempt += 1;
      deleteCalls.push(deleteAttempt);
      if (deleteAttempt === 1) {
        await route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ error: { code: "CONFLICT", message: "Order is being checked by kitchen" } })
        });
        return;
      }
      orderStatus = "CANCELLED";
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
  await page.waitForSelector('[data-testid="order-status"]', { state: "visible" });
  assert.equal((await page.locator('[data-testid="order-status"]').textContent())?.trim(), "PLACED");
  await page.screenshot({ path: path.join(SHOTS_DIR, "order-initial.png"), fullPage: false });

  // Cancel? shows confirm, Keep order aborts with ZERO DELETE calls
  await page.locator('[data-testid="cancel-order"]').click();
  await page.waitForSelector('[data-testid="confirm-cancel-order"]', { state: "visible" });
  await page.screenshot({ path: path.join(SHOTS_DIR, "order-confirm.png"), fullPage: false });
  await page.locator('[data-testid="abort-cancel-order"]').click();
  await page.waitForSelector('[data-testid="cancel-order"]', { state: "visible" });
  assert.equal(deleteCalls.length, 0, "Abort must send ZERO DELETE calls");

  // Re-open confirm and submit -> 409 keeps confirmation open and displays error
  await page.locator('[data-testid="cancel-order"]').click();
  await page.locator('[data-testid="confirm-cancel-order"]').click();
  const errorAlert = page.locator('aside p[role="alert"]');
  await errorAlert.waitFor({ state: "visible" });
  assert.equal(deleteCalls.length, 1);
  assert.match((await errorAlert.textContent()) || "", /Order is being checked by kitchen/);
  assert.equal(await page.locator('[data-testid="confirm-cancel-order"]').isVisible(), true, "Confirm stays open on 409");
  await page.screenshot({ path: path.join(SHOTS_DIR, "order-failed-retry.png"), fullPage: false });

  // Retry succeeds -> status becomes CANCELLED, cancel controls removed
  await page.locator('[data-testid="confirm-cancel-order"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="order-status"]')?.textContent?.trim() === "CANCELLED");
  assert.equal(deleteCalls.length, 2);
  assert.equal(await page.locator('[data-testid="cancel-order"]').count(), 0);
  assert.equal(await page.locator('[data-testid="confirm-cancel-order"]').count(), 0);
  await page.screenshot({ path: path.join(SHOTS_DIR, "order-cancelled.png"), fullPage: false });

  report.orderCancellation = {
    mocked: true,
    deleteCalls: deleteCalls.length,
    finalStatus: "CANCELLED",
    cancelControlsRemoved: true,
    consoleErrors: consoleErrors.filter((e) => !e.includes("409")),
    pageErrors
  };
  await ctx.close();
}

async function runHomepageSuite(browser, report) {
  for (const vp of [
    { name: "1440", width: 1440, height: 900 },
    { name: "1280", width: 1280, height: 800 },
    { name: "768", width: 768, height: 1024 },
    { name: "390", width: 390, height: 844 },
    { name: "360", width: 360, height: 800 }
  ]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await ctx.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    const badResponses = [];
    page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => { if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url()}`); });

    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await page.waitForTimeout(250);
    const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert.equal(overflowX, false, `Unexpected horizontal overflow on / at ${vp.name}`);
    assert.equal(badResponses.length, 0, `Unexpected 4xx/5xx responses on / at ${vp.name}: ${badResponses.join(", ")}`);
    assert.equal(consoleErrors.length, 0, `Unexpected console errors on / at ${vp.name}: ${consoleErrors.join(", ")}`);
    assert.equal(pageErrors.length, 0, `Unexpected page errors on / at ${vp.name}: ${pageErrors.join(", ")}`);

    if (vp.name === "1440" || vp.name === "390") {
      await page.screenshot({ path: path.join(SHOTS_DIR, `final-home-${vp.name}.png`), fullPage: false });
    }
    report.homepage[vp.name] = { overflowX, consoleErrors: 0, pageErrors: 0, badResponses: 0 };
    await ctx.close();
  }
}

(async () => {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const server = spawn(
    process.execPath,
    [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      stdio: "pipe",
      env: { ...process.env, TWIGGY_UI_HARNESS: "1" }
    }
  );
  let browser;
  const report = { cart: {}, orderCancellation: {}, homepage: {} };
  try {
    await waitForServer(BASE_URL);
    browser = await chromium.launch({ headless: true });
    await runHomepageSuite(browser, report);
    await runCartSuite(browser, report);
    await runOrderCancellationSuite(browser, report);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    if (browser) await browser.close();
    server.kill("SIGTERM");
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
