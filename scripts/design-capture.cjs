/* eslint-disable no-console */
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("@playwright/test");

const BASE_URL = (process.env.DESIGN_BASE_URL || "https://twiggy-genie-lac.vercel.app").replace(/\/+$/, "");
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const OUTPUT = path.join(process.cwd(), "reports", "design_iteration", TODAY, "after");
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };
const summary = {
  baseUrl: BASE_URL, capturedAt: new Date().toISOString(), istDate: TODAY,
  captures: [], metrics: [], consoleErrors: [], pageErrors: [], requestFailures: [], httpErrors: [],
  syntheticAccountCreated: false, accountEmail: null,
  flow: { onboardingCaptured: false, genieCaptured: false, cartObserved: false, previewObserved: false,
    orderPlaced: false, orderTracked: false, orderCancelled: false, chatRestored: false, ordersPageCaptured: false },
  cleanup: "Synthetic account cleanup must be performed after reviewing the recorded email and confirming test-order state."
};

fs.mkdirSync(OUTPUT, { recursive: true });

function safeName(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

async function collectMetrics(page, route, viewportName) {
  return page.evaluate(({ route, viewportName }) => {
    const rect = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { selector, x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width),
        height: Math.round(r.height), fontSize: cs.fontSize, lineHeight: cs.lineHeight,
        color: cs.color, background: cs.backgroundColor };
    };
    const main = document.querySelector("main");
    const mainHeight = main ? Math.round(main.getBoundingClientRect().height) : 0;
    return {
      route, viewportName, viewport: { width: innerWidth, height: innerHeight },
      document: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
      mainHeight, approximateEmptySpaceRatio: mainHeight > 0
        ? Number(Math.max(0, 1 - Math.min(mainHeight, innerHeight) / Math.max(mainHeight, innerHeight)).toFixed(3)) : null,
      elements: [rect("header"), rect("main"), rect("main h1"), rect(".tw-chat-panel"),
        rect(".tw-empty-state"), rect(".tw-mobile-cart-trigger"), rect(".card")].filter(Boolean)
    };
  }, { route, viewportName });
}

async function capture(page, route, label, viewport, viewportName) {
  await page.setViewportSize(viewport);
  await page.goto(BASE_URL + route, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(850);
  const file = path.join(OUTPUT, safeName(label) + "-" + viewportName + ".png");
  await page.screenshot({ path: file, fullPage: true, animations: "disabled" });
  summary.captures.push(path.relative(process.cwd(), file).replace(/\\/g, "/"));
  summary.metrics.push(await collectMetrics(page, route, viewportName));
}

function attachDiagnostics(page) {
  page.on("console", (message) => { if (message.type() === "error") summary.consoleErrors.push(message.text().slice(0, 500)); });
  page.on("pageerror", (error) => summary.pageErrors.push(error.message.slice(0, 500)));
  page.on("requestfailed", (request) => summary.requestFailures.push({
    url: request.url(), error: request.failure() ? request.failure().errorText : "unknown"
  }));
  page.on("response", (response) => {
    if (response.status() >= 500) summary.httpErrors.push({ status: response.status(), url: response.url() });
  });
}

async function main() {
  let browser;
  let authContext;
  try {
    browser = await chromium.launch({ headless: true });
    const publicContext = await browser.newContext({ viewport: DESKTOP, reducedMotion: "reduce" });
    const publicPage = await publicContext.newPage();
    attachDiagnostics(publicPage);
    await capture(publicPage, "/", "home", DESKTOP, "desktop");
    await capture(publicPage, "/", "home", MOBILE, "mobile");
    await publicContext.close();

    authContext = await browser.newContext({ viewport: DESKTOP, reducedMotion: "reduce" });
    const page = await authContext.newPage();
    attachDiagnostics(page);

    const stamp = Date.now();
    const email = "twiggy-visual-" + stamp + "@example.test";
    const password = "Twiggy!Visual-" + stamp + "-A1";
    summary.accountEmail = email;

    await page.goto(BASE_URL + "/signup", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.locator('input[name="name"]').fill("Twiggy Visual QA");
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.locator('select[name="city"]').selectOption("Hyderabad");
    await page.locator('select[name="diet"]').selectOption("veg");
    await page.locator('input[name="allergens"]').fill("peanuts");
    await page.locator('input[name="budget"]').fill("500");
    await page.getByRole("button", { name: /Create account/i }).click();
    await page.waitForURL(/\/onboarding(?:$|[?#])/, { timeout: 45000 });
    summary.syntheticAccountCreated = true;

    await page.waitForTimeout(1200);
    await capture(page, "/onboarding", "onboarding", DESKTOP, "desktop");
    await page.locator("select").nth(0).selectOption("Hyderabad");
    await page.locator("select").nth(1).selectOption("veg");
    await page.locator("select").nth(2).selectOption("en");
    await page.locator('input[placeholder*="peanuts"]').fill("peanuts");
    await page.locator('input[type="number"]').fill("500");
    summary.flow.onboardingCaptured = true;
    await capture(page, "/onboarding", "onboarding", MOBILE, "mobile");
    await page.getByRole("button", { name: /Save food profile/i }).click();
    await page.waitForURL(/\/genie(?:$|[?#])/, { timeout: 45000 });

    await page.setViewportSize(DESKTOP);
    await page.locator("textarea").waitFor({ timeout: 45000 });
    await page.locator("textarea").fill("Add dish D1444 to my cart if its restaurant is open right now. Use the exact dish ID D1444.");
    await page.getByRole("button", { name: /Send/i }).click();
    try { await page.locator(".tw-message-assistant").last().waitFor({ timeout: 35000 }); } catch {}
    await page.waitForTimeout(1800);
    summary.flow.genieCaptured = true;

    const cartText = await page.locator("aside").first().innerText().catch(() => "");
    summary.flow.cartObserved = /D1444|Mysore Masala|items/i.test(cartText);
    await capture(page, "/genie", "genie-after-search", DESKTOP, "desktop");

    const previewButton = page.getByRole("button", { name: /Preview order/i });
    if (await previewButton.count() && await previewButton.isEnabled().catch(() => false)) {
      await previewButton.click();
      await page.getByRole("button", { name: /Yes, place order|Yes, place this order/i }).waitFor({ timeout: 15000 });
      summary.flow.previewObserved = true;
      await capture(page, "/genie", "genie-preview", DESKTOP, "desktop");
      await page.getByRole("button", { name: /Yes, place order|Yes, place this order/i }).click();
      try { await page.getByText(/Order ID:/i).waitFor({ timeout: 20000 }); summary.flow.orderPlaced = true; } catch {}
      if (summary.flow.orderPlaced) {
        const track = page.getByRole("button", { name: /Track order/i });
        if (await track.count()) { await track.click(); await page.waitForTimeout(500); summary.flow.orderTracked = true; }
        const cancel = page.getByRole("button", { name: /Cancel order/i });
        if (await cancel.count() && await cancel.isEnabled().catch(() => false)) {
          await cancel.click();
          try { await page.getByText(/CANCELLED/i).waitFor({ timeout: 12000 }); summary.flow.orderCancelled = true; } catch {}
        }
      }
    }

    await capture(page, "/genie", "genie-current-order", DESKTOP, "desktop");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1800);
    summary.flow.chatRestored = await page.locator(".tw-message-user, .tw-message-assistant").count() > 0;
    await capture(page, "/genie", "genie-reload", DESKTOP, "desktop");

    await page.goto(BASE_URL + "/orders", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(1000);
    summary.flow.ordersPageCaptured = true;
    await capture(page, "/orders", "orders", DESKTOP, "desktop");

    await page.setViewportSize(MOBILE);
    await page.goto(BASE_URL + "/genie", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(1100);
    await capture(page, "/genie", "genie", MOBILE, "mobile");
    const openCart = page.getByRole("button", { name: /Open/i }).first();
    if (await openCart.count()) {
      await openCart.click();
      await page.waitForTimeout(300);
      const sheet = path.join(OUTPUT, "genie-cart-sheet-mobile.png");
      await page.screenshot({ path: sheet, fullPage: true, animations: "disabled" });
      summary.captures.push(path.relative(process.cwd(), sheet).replace(/\\/g, "/"));
    }
    await page.goto(BASE_URL + "/orders", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(800);
    await capture(page, "/orders", "orders", MOBILE, "mobile");
    await page.goto(BASE_URL + "/onboarding", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(900);
    await capture(page, "/onboarding", "onboarding-saved", MOBILE, "mobile");
  } catch (error) {
    summary.fatalError = error instanceof Error ? error.name + ": " + error.message : String(error);
  } finally {
    if (authContext) await authContext.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
    fs.writeFileSync(path.join(OUTPUT, "capture-summary.json"), JSON.stringify(summary, null, 2));
  }
}

main().then(() => {
  console.log(JSON.stringify(summary, null, 2));
  if (summary.fatalError) process.exitCode = 1;
}).catch((error) => { console.error(error); process.exitCode = 1; });
