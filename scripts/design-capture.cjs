/* eslint-disable no-console */
/**
 * One combined production visual capture and authenticated acceptance pass.
 * Run once after release: node scripts/design-capture.cjs
 * Artifacts: reports/design_iteration/YYYY-MM-DD/after-2/
 */
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("@playwright/test");

const BASE_URL = (process.env.DESIGN_BASE_URL || "https://twiggy-genie-lac.vercel.app").replace(/\/+$/, "");
const DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const OUTPUT = path.join(process.cwd(), "reports", "design_iteration", DATE, "after-2");
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };
const summary = {
  baseUrl: BASE_URL, capturedAt: new Date().toISOString(), istDate: DATE,
  loader: { observed: false, durationMs: null, reducedMotion: "no-preference" },
  sticky: { chapters: [], cardPositions: [], activeStateChanged: false, cardStayedNearHeader: false, rootOverflow: null },
  flow: { accountCreated: false, onboardingSaved: false, dishId: null, cartObserved: false,
    previewClicked: false, previewObserved: false, previewHitTest: null, orderPlaced: false, orderId: null,
    trackClicked: false, cancelled: false, cancelDisabledAfterward: false, reloadRestoredChat: false,
    reloadRestoredOrderCard: false, ordersListedCancelled: false, mobileComposerVisible: false,
    mobileCartOpened: false, mobilePreviewClicked: false, availabilityOutcome: null },
  captures: [], metrics: [], consoleErrors: [], pageErrors: [], requestFailures: [], httpErrors: [],
  accountEmail: null, fatalError: null
};
fs.mkdirSync(OUTPUT, { recursive: true });
const safe = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function attachDiagnostics(page) {
  page.on("console", (message) => { if (message.type() === "error") summary.consoleErrors.push(message.text().slice(0, 600)); });
  page.on("pageerror", (error) => summary.pageErrors.push(error.message.slice(0, 600)));
  page.on("requestfailed", (request) => summary.requestFailures.push({ url: request.url(), error: request.failure()?.errorText ?? "unknown" }));
  page.on("response", (response) => { if (response.status() >= 500) summary.httpErrors.push({ status: response.status(), url: response.url() }); });
}
async function metrics(page, route, viewport) {
  const value = await page.evaluate(({ route, viewport }) => {
    const read = (selector) => {
      const node = document.querySelector(selector);
      if (!node) return null;
      const box = node.getBoundingClientRect(), style = getComputedStyle(node);
      return { selector, x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width),
        height: Math.round(box.height), position: style.position, color: style.color, opacity: style.opacity };
    };
    return { route, viewport, size: { width: innerWidth, height: innerHeight },
      documentWidth: document.documentElement.scrollWidth,
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
      elements: [read("header"), read("main"), read(".tw-process-stage-column"), read(".tw-process-stage"),
        read(".tw-process-mobile-progress"), read(".tw-mobile-cart-trigger"), read(".tw-chat-composer")].filter(Boolean) };
  }, { route, viewport });
  summary.metrics.push(value);
}
async function capture(page, route, label, viewport, viewportName, options = {}) {
  await page.setViewportSize(viewport);
  await page.goto(BASE_URL + route, { waitUntil: "domcontentloaded", timeout: 60000 });
  if (options.waitLoader) {
    const loader = page.locator('[data-testid="home-preloader"]'), started = Date.now();
    try {
      await loader.waitFor({ state: "visible", timeout: 1200 });
      summary.loader.observed = true;
      await loader.waitFor({ state: "hidden", timeout: 4000 });
      summary.loader.durationMs = Date.now() - started;
    } catch { summary.loader.durationMs = Date.now() - started; }
  }
  await page.waitForTimeout(options.delay ?? 500);
  const file = path.join(OUTPUT, safe(label) + "-" + viewportName + ".png");
  await page.screenshot({ path: file, fullPage: options.fullPage !== false, animations: "disabled" });
  summary.captures.push(path.relative(process.cwd(), file).replace(/\\/g, "/"));
  await metrics(page, route, viewportName);
}
async function recordStickyStory(page) {
  await page.goto(BASE_URL + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(900);
  summary.sticky.rootOverflow = await page.evaluate(() => ({
    main: { overflow: getComputedStyle(document.querySelector("main")).overflow,
      x: getComputedStyle(document.querySelector("main")).overflowX, y: getComputedStyle(document.querySelector("main")).overflowY },
    section: { overflow: getComputedStyle(document.querySelector("#process")).overflow,
      x: getComputedStyle(document.querySelector("#process")).overflowX, y: getComputedStyle(document.querySelector("#process")).overflowY },
    stickyPosition: getComputedStyle(document.querySelector(".tw-process-stage-column")).position
  }));
  for (let index = 0; index < 6; index += 1) {
    await page.locator('[data-process-step="' + index + '"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(380);
    const state = await page.evaluate((index) => {
      const stage = document.querySelector(".tw-process-stage-column"), rect = stage.getBoundingClientRect();
      const active = document.querySelector('[data-process-step][data-active="true"]');
      return { requested: index, active: active ? Number(active.getAttribute("data-process-step")) : null,
        stageY: Math.round(rect.y), stagePosition: getComputedStyle(stage).position,
        chapterY: Math.round(document.querySelector('[data-process-step="' + index + '"]').getBoundingClientRect().y) };
    }, index);
    summary.sticky.chapters.push(state);
    summary.sticky.cardPositions.push(state.stageY);
    const shot = path.join(OUTPUT, "process-chapter-" + String(index + 1).padStart(2, "0") + "-desktop.png");
    await page.screenshot({ path: shot, fullPage: false, animations: "disabled" });
    summary.captures.push(path.relative(process.cwd(), shot).replace(/\\/g, "/"));
  }
  summary.sticky.activeStateChanged = summary.sticky.chapters.filter((v) => v.active === v.requested).length >= 5;
  summary.sticky.cardStayedNearHeader = summary.sticky.cardPositions.every((y) => y >= 80 && y <= 150);
}

async function main() {
  let browser, context;
  try {
    browser = await chromium.launch({ headless: true });
    const publicContext = await browser.newContext({ viewport: DESKTOP, reducedMotion: "no-preference" });
    const publicPage = await publicContext.newPage();
    attachDiagnostics(publicPage);
    await capture(publicPage, "/", "landing", DESKTOP, "desktop", { waitLoader: true, delay: 250 });
    await recordStickyStory(publicPage);
    await capture(publicPage, "/", "landing", MOBILE, "mobile", { delay: 300 });
    await publicContext.close();

    context = await browser.newContext({ viewport: DESKTOP, reducedMotion: "reduce" });
    const page = await context.newPage();
    attachDiagnostics(page);
    const stamp = Date.now(), email = "twiggy-acceptance-" + stamp + "@example.test";
    const password = "Twiggy!Acceptance-" + stamp + "-A1";
    summary.accountEmail = email;
    await page.goto(BASE_URL + "/signup", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.locator('input[name="name"]').fill("Twiggy Acceptance QA");
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.locator('select[name="city"]').selectOption("Hyderabad");
    await page.locator('select[name="diet"]').selectOption("veg");
    await page.locator('input[name="allergens"]').fill("peanuts");
    await page.locator('input[name="budget"]').fill("500");
    await page.getByRole("button", { name: /Create account/i }).click();
    await page.waitForURL(/\\/onboarding(?:$|[?#])/, { timeout: 45000 });
    summary.flow.accountCreated = true;
    await page.waitForTimeout(800);
    await page.locator("select").nth(0).selectOption("Hyderabad");
    await page.locator("select").nth(1).selectOption("veg");
    await page.locator("select").nth(2).selectOption("en");
    await page.locator('input[placeholder*="peanuts"]').fill("peanuts");
    await page.locator('input[type="number"]').fill("500");
    await capture(page, "/onboarding", "onboarding", DESKTOP, "desktop");
    await page.getByRole("button", { name: /Save food profile/i }).click();
    await page.waitForURL(/\\/genie(?:$|[?#])/, { timeout: 45000 });
    summary.flow.onboardingSaved = true;

    const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
    const parts = clock.split(":").map(Number), mins = parts[0] * 60 + parts[1];
    const dishId = mins >= 1080 && mins < 1380 ? "D1731" : mins < 1380 ? "D1444" : null;
    summary.flow.dishId = dishId;
    summary.flow.availabilityOutcome = dishId ? "Requested a server-side open-hours check for " + dishId + " at " + clock + " IST." : "After 23:00 IST: no add attempted; fail-closed.";
    if (dishId) {
      await page.locator("textarea").fill("Add dish " + dishId + " to my cart only if its restaurant is open right now. Use the exact dish ID " + dishId + ".");
      await page.getByRole("button", { name: /Send/i }).click();
      await page.waitForTimeout(18000);
    }
    const cartText = await page.locator(".tw-genie-workspace aside").first().innerText().catch(() => "");
    summary.flow.cartObserved = dishId ? /Mysore Masala|Sprouts Chaat|1 items/i.test(cartText) && !/0 items/.test(cartText) : false;
    await capture(page, "/genie", "genie-cart", DESKTOP, "desktop");
    if (summary.flow.cartObserved) {
      const preview = page.getByRole("button", { name: /Preview order/i });
      summary.flow.previewHitTest = await preview.evaluate((node) => {
        const r = node.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2);
        return { target: hit?.tagName, ownButton: hit === node || node.contains(hit), mobileBar: Boolean(hit?.closest(".tw-mobile-cart-trigger")) };
      });
      await preview.click({ timeout: 8000 });
      summary.flow.previewClicked = true;
      await page.getByRole("button", { name: /Yes, place order|Yes, place this order/i }).waitFor({ timeout: 15000 });
      summary.flow.previewObserved = true;
      await capture(page, "/genie", "genie-preview", DESKTOP, "desktop");
      await page.getByRole("button", { name: /Yes, place order|Yes, place this order/i }).click();
      await page.getByText(/Order ID:/i).waitFor({ timeout: 20000 });
      summary.flow.orderPlaced = true;
      summary.flow.orderId = await page.getByText(/Order ID:/i).first().innerText();
      await capture(page, "/genie", "genie-placed", DESKTOP, "desktop");
      await page.getByRole("button", { name: /Track order/i }).click();
      summary.flow.trackClicked = true;
      const cancel = page.getByRole("button", { name: /Cancel order/i });
      if (await cancel.isEnabled().catch(() => false)) {
        await cancel.click();
        await page.getByText(/CANCELLED/i).waitFor({ timeout: 15000 });
        summary.flow.cancelled = true;
      } else summary.flow.cancelBlocked = "Cancellation was already outside the allowed state.";
      summary.flow.cancelDisabledAfterward = !(await cancel.isEnabled().catch(() => false));
      await capture(page, "/genie", "genie-cancelled", DESKTOP, "desktop");
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1300);
      summary.flow.reloadRestoredChat = await page.locator(".tw-message-user, .tw-message-assistant").count() > 0;
      summary.flow.reloadRestoredOrderCard = await page.getByText(/Order ID:/i).count() > 0;
      await capture(page, "/genie", "genie-reload", DESKTOP, "desktop");
      await page.goto(BASE_URL + "/orders", { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForTimeout(800);
      summary.flow.ordersListedCancelled = await page.getByText(/CANCELLED/i).count() > 0;
      await capture(page, "/orders", "orders", DESKTOP, "desktop");
    }

    await page.setViewportSize(MOBILE);
    await page.goto(BASE_URL + "/genie", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(900);
    summary.flow.mobileComposerVisible = await page.locator(".tw-chat-composer").isVisible().catch(() => false);
    await capture(page, "/genie", "genie", MOBILE, "mobile");
    const openCart = page.locator(".tw-mobile-cart-trigger");
    if (await openCart.isVisible().catch(() => false)) {
      await openCart.click();
      summary.flow.mobileCartOpened = await page.locator(".tw-mobile-cart-sheet").isVisible().catch(() => false);
      await page.waitForTimeout(200);
      const sheet = path.join(OUTPUT, "genie-cart-sheet-mobile.png");
      await page.screenshot({ path: sheet, fullPage: false, animations: "disabled" });
      summary.captures.push(path.relative(process.cwd(), sheet).replace(/\\/g, "/"));
      const mobilePreview = page.locator(".tw-mobile-cart-sheet").getByRole("button", { name: /Preview order/i });
      if (await mobilePreview.isEnabled().catch(() => false)) {
        await mobilePreview.click();
        summary.flow.mobilePreviewClicked = true;
        await page.getByRole("button", { name: /Yes, place order|Yes, place this order/i }).waitFor({ timeout: 12000 });
        await page.getByRole("button", { name: /Dismiss/i }).click().catch(() => {});
      }
    }
    await page.goto(BASE_URL + "/orders", { waitUntil: "domcontentloaded", timeout: 60000 });
    await capture(page, "/orders", "orders", MOBILE, "mobile");
    await page.goto(BASE_URL + "/onboarding", { waitUntil: "domcontentloaded", timeout: 60000 });
    await capture(page, "/onboarding", "onboarding-saved", MOBILE, "mobile");
  } catch (error) {
    summary.fatalError = error instanceof Error ? error.name + ": " + error.message : String(error);
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
    fs.writeFileSync(path.join(OUTPUT, "capture-summary.json"), JSON.stringify(summary, null, 2));
  }
}
main().then(() => { console.log(JSON.stringify(summary, null, 2)); if (summary.fatalError) process.exitCode = 1; })
  .catch((error) => { console.error(error); process.exitCode = 1; });