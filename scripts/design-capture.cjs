/* eslint-disable no-console */
/**
 * One combined production visual capture and authenticated acceptance pass.
 * Run once after release: node scripts/design-capture.cjs
 * Artifacts: reports/design_iteration/YYYY-MM-DD/after-4/
 */
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("@playwright/test");

const BASE_URL = (process.env.DESIGN_BASE_URL || "https://twiggy-genie-lac.vercel.app").replace(/\/+$/, "");
const DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const OUTPUT = path.join(process.cwd(), "reports", "design_iteration", DATE, "after-4");
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };
const summary = {
  baseUrl: BASE_URL, capturedAt: new Date().toISOString(), istDate: DATE,
  loader: { observed: false, durationMs: null, reducedMotion: "no-preference" },
  sticky: { chapters: [], cardPositions: [], activeStateChanged: false, cardStayedNearHeader: false, chapter06StageY: null, rootOverflow: null },
  flow: { accountCreated: false, onboardingSaved: false, dishId: null, cartObserved: false,
    previewClicked: false, previewObserved: false, previewHitTest: null, confirmationId: null,
    confirmClicked: false, confirmResponse: null, reconfirmRequired: false, orderPlaced: false,
    orderId: null, orderRecordVerified: false, trackClicked: false, cancelled: false,
    cancelDisabledAfterward: false, reloadRestoredChat: false, reloadRestoredOrderCard: false,
    ordersListedCancelled: false, orderDetailListedCancelled: false, mobileComposerVisible: false,
    mobileComposerUsable: false, mobileComposerNotCovered: false, mobileBeforeAddCaptured: false,
    mobileAfterAddCaptured: false, mobileCartOpened: false, mobilePreviewClicked: false,
    mobilePreviewCardObserved: false, mobilePreviewHitTest: null, mobileOrdersListedCancelled: false,
    languageHinglishObserved: false, englishReplyNoHinglish: false, languagePersisted: false,
    availabilityOutcome: null },
  assertionFailures: [],
  captures: [], metrics: [], consoleErrors: [], pageErrors: [], requestFailures: [], httpErrors: [],
  accountEmail: null, fatalError: null
};
fs.mkdirSync(OUTPUT, { recursive: true });
const safe = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
function assertResult(name, passed, detail = null) {
  if (!passed) summary.assertionFailures.push({ name, detail });
  return passed;
}
async function isExactStatus(locator, expected) {
  const value = (await locator.textContent().catch(() => ""))?.trim() ?? "";
  return value === expected;
}

function attachDiagnostics(page) {
  page.on("console", (message) => { if (message.type() === "error") summary.consoleErrors.push(message.text().slice(0, 600)); });
  page.on("pageerror", (error) => summary.pageErrors.push(error.message.slice(0, 600)));
  page.on("requestfailed", (request) => summary.requestFailures.push({ url: request.url(), error: request.failure()?.errorText ?? "unknown" }));
  const requestStarted = new WeakMap();
  page.on("request", (request) => requestStarted.set(request, Date.now()));
  page.on("response", (response) => {
    if (response.status() >= 500) summary.httpErrors.push({ status: response.status(), url: response.url() });
    if (response.url().includes("/api/chat/confirm")) {
      summary.flow.confirmResponse = {
        status: response.status(),
        durationMs: Date.now() - (requestStarted.get(response.request()) ?? Date.now())
      };
    }
  });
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
  if (options.navigate !== false) {
    await page.goto(BASE_URL + route, { waitUntil: "domcontentloaded", timeout: 60000 });
  }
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
    await page.locator('[data-process-step="' + index + '"]').evaluate((element) => {
      element.scrollIntoView({ block: "center", behavior: "instant" });
    });
    await page.waitForTimeout(520);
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
  summary.sticky.activeStateChanged = summary.sticky.chapters.length === 6 &&
    summary.sticky.chapters.every((v, index) => v.active === index);
  summary.sticky.chapter06StageY = summary.sticky.cardPositions[5] ?? null;
  summary.sticky.cardStayedNearHeader = summary.sticky.cardPositions.length === 6 &&
    summary.sticky.cardPositions.slice(1).every((y) => y >= 100 && y <= 135);
  assertResult("sticky.active.01-to-06", summary.sticky.activeStateChanged, summary.sticky.chapters);
  assertResult("sticky.card.pinned.after-first-chapter", summary.sticky.cardStayedNearHeader, summary.sticky.cardPositions);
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
    await page.waitForURL(/\/onboarding(?:$|[?#])/, { timeout: 45000 });
    summary.flow.accountCreated = true;
    await page.waitForTimeout(800);
    await page.locator("select").nth(0).selectOption("Hyderabad");
    await page.locator("select").nth(1).selectOption("veg");
    await page.locator("select").nth(2).selectOption("en");
    await page.locator('input[placeholder*="peanuts"]').fill("peanuts");
    await page.locator('input[type="number"]').fill("500");
    await capture(page, "/onboarding", "onboarding", DESKTOP, "desktop", { navigate: false });
    await page.getByRole("button", { name: /Save food profile/i }).click();
    await page.waitForURL(/\/genie(?:$|[?#])/, { timeout: 45000 });
    summary.flow.onboardingSaved = true;

    const languageSelector = page.getByRole("combobox", { name: "Genie response language" });
    await languageSelector.selectOption("hinglish");
    let assistantCount = await page.locator(".tw-message-assistant").count();
    await page.locator("textarea").fill("Namaste Genie, mujhe Hinglish mein ek chhota greeting do.");
    await page.getByRole("button", { name: /Send/i }).click();
    await page.locator(".tw-message-assistant").nth(assistantCount).waitFor({ timeout: 45000 });
    const hinglishReply = await page.locator(".tw-message-assistant").last().innerText();
    summary.flow.languageHinglishObserved = hinglishReply.trim().length > 0;

    await languageSelector.selectOption("en");
    assistantCount = await page.locator(".tw-message-assistant").count();
    await page.locator("textarea").fill("Please reply only in English. What is two plus two?");
    await page.getByRole("button", { name: /Send/i }).click();
    await page.locator(".tw-message-assistant").nth(assistantCount).waitFor({ timeout: 45000 });
    const englishReply = await page.locator(".tw-message-assistant").last().innerText();
    const englishTokens = englishReply.toLowerCase().split(/[^a-z]+/);
    summary.flow.englishReplyNoHinglish = englishTokens.length > 0 &&
      !englishTokens.some((word) => ["hai", "aur", "kya", "haan", "nahi", "mujhe", "aap", "bolo"].includes(word));

    const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
    const parts = clock.split(":").map(Number), mins = parts[0] * 60 + parts[1];
    const dishId = mins >= 1080 || mins < 120 ? "D1731" : mins < 1380 ? "D1444" : null;
    summary.flow.dishId = dishId;
    summary.flow.availabilityOutcome = dishId ? "Requested a server-side open-hours check for " + dishId + " at " + clock + " IST." : "No configured acceptance dish is eligible at this IST time; fail-closed.";
    if (dishId) {
      await page.locator("textarea").fill("Add dish " + dishId + " to my cart only if its restaurant is open right now. Use the exact dish ID " + dishId + ".");
      await page.getByRole("button", { name: /Send/i }).click();
      await page.waitForTimeout(18000);
    }
    const cartText = await page.locator(".tw-genie-workspace aside").first().innerText().catch(() => "");
    summary.flow.cartObserved = dishId ? /Mysore Masala|Sprouts Chaat|1 items/i.test(cartText) && !/0 items/.test(cartText) : false;
    await capture(page, "/genie", "genie-cart", DESKTOP, "desktop", { navigate: false });
    if (summary.flow.cartObserved) {
      const preview = page.getByRole("button", { name: /Preview order/i });
      summary.flow.previewHitTest = await preview.evaluate((node) => {
        const r = node.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2);
        return { target: hit?.tagName, ownButton: hit === node || node.contains(hit), mobileBar: Boolean(hit?.closest(".tw-mobile-cart-trigger")) };
      });
      const previewResponsePromise = page.waitForResponse(
        (response) => response.url().includes("/api/cart/preview") && response.request().method() === "POST",
        { timeout: 30000 }
      );
      await preview.click({ timeout: 12000 });
      const previewResponse = await previewResponsePromise;
      const previewBody = await previewResponse.json().catch(() => ({}));
      summary.flow.confirmationId = previewBody.confirmation_id ?? null;
      summary.flow.previewClicked = true;
      await page.getByRole("button", { name: /Yes, place order|Yes, place this order/i }).waitFor({ timeout: 20000 });
      summary.flow.previewObserved = true;
      await capture(page, "/genie", "genie-preview", DESKTOP, "desktop", { navigate: false });
      assertResult("desktop.preview.hit-test", Boolean(summary.flow.previewHitTest?.ownButton), summary.flow.previewHitTest);
      const confirmButton = page.getByTestId("confirm-order");
      await confirmButton.waitFor({ state: "visible", timeout: 15000 });
      await confirmButton.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.evaluate(() => document.getAnimations().forEach((animation) => animation.finish()));
      const confirmResponsePromise = page.waitForResponse(
        (response) => response.url().includes("/api/chat/confirm") && response.request().method() === "POST",
        { timeout: 120000 }
      );
      await confirmButton.click({ timeout: 15000 });
      summary.flow.confirmClicked = true;
      let confirmResponse = await confirmResponsePromise;
      let confirmBody = await confirmResponse.json().catch(() => ({}));
      summary.flow.confirmResponse = {
        status: confirmResponse.status(),
        bodyStatus: confirmBody.status ?? null,
        message: confirmBody.message ?? confirmBody.error?.message ?? null
      };
      if (confirmBody.status === "reconfirm_required") {
        summary.flow.reconfirmRequired = true;
        const secondResponsePromise = page.waitForResponse(
          (response) => response.url().includes("/api/chat/confirm") && response.request().method() === "POST",
          { timeout: 120000 }
        );
        await confirmButton.click({ timeout: 15000 });
        confirmResponse = await secondResponsePromise;
        confirmBody = await confirmResponse.json().catch(() => ({}));
        summary.flow.confirmResponse.secondStatus = confirmResponse.status();
        summary.flow.confirmResponse.secondBodyStatus = confirmBody.status ?? null;
      }
      if (!confirmResponse.ok && confirmBody.status !== "already_placed") {
        throw new Error("Confirmation route returned " + confirmResponse.status() + ": " +
          (confirmBody.error?.message ?? confirmBody.message ?? "unknown confirmation error"));
      }
      await page.getByText(/Order ID:/i).waitFor({ timeout: 120000 });
      summary.flow.orderPlaced = true;
      summary.flow.orderId = await page.getByText(/Order ID:/i).first().innerText();
      const orderIdValue = summary.flow.orderId.replace("Order ID:", "").trim();
      const orderApiResponse = await page.request.get(BASE_URL + "/api/orders/" + orderIdValue);
      summary.flow.orderRecordVerified = orderApiResponse.ok();
      summary.flow.orderApiStatus = orderApiResponse.status();
      assertResult("desktop.order-api-record", summary.flow.orderRecordVerified, summary.flow.orderApiStatus);
      await capture(page, "/genie", "genie-placed", DESKTOP, "desktop", { navigate: false });
      const trackResponsePromise = page.waitForResponse(
        (response) => response.url().includes("/api/orders/") && response.request().method() === "GET",
        { timeout: 30000 }
      );
      await page.getByRole("button", { name: /Track order/i }).click({ timeout: 15000 });
      summary.flow.trackClicked = true;
      const trackResponse = await trackResponsePromise;
      summary.flow.trackHttpStatus = trackResponse.status();
      assertResult("desktop.track-response", trackResponse.ok(), summary.flow.trackHttpStatus);
      const cancel = page.getByTestId("cancel-order");
      if (await cancel.isEnabled().catch(() => false)) {
        const cancelResponsePromise = page.waitForResponse(
          (response) => response.url().includes("/api/orders/") && response.request().method() === "DELETE",
          { timeout: 30000 }
        );
        await cancel.click({ timeout: 15000 });
        const cancelResponse = await cancelResponsePromise;
        summary.flow.cancelHttpStatus = cancelResponse.status();
      } else {
        summary.flow.cancelBlocked = "Cancellation was already outside the allowed state.";
      }
      const orderStatus = page.getByTestId("order-status");
      await page.waitForFunction(
        () => document.querySelector('[data-testid="order-status"]')?.textContent?.trim() === "CANCELLED",
        null,
        { timeout: 30000 }
      ).catch(() => undefined);
      summary.flow.cancelled = await isExactStatus(orderStatus, "CANCELLED");
      summary.flow.cancelDisabledAfterward = await cancel.isDisabled().catch(() => false);
      assertResult("desktop.cancelled.status-badge", summary.flow.cancelled);
      assertResult("desktop.cancel-button.disabled-after-cancel", summary.flow.cancelDisabledAfterward);
      await capture(page, "/genie", "genie-cancelled", DESKTOP, "desktop", { navigate: false });

      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator(".tw-chat-composer").waitFor({ state: "visible", timeout: 45000 }).catch(() => undefined);
      await page.waitForFunction(
        () => document.querySelectorAll(".tw-message-user, .tw-message-assistant").length > 0,
        null,
        { timeout: 45000 }
      ).catch(() => undefined);
      await page.waitForFunction(
        () => document.querySelector('[data-testid="order-status"]')?.textContent?.trim() === "CANCELLED",
        null,
        { timeout: 45000 }
      ).catch(() => undefined);
      summary.flow.reloadRestoredChat = await page.locator(".tw-message-user, .tw-message-assistant").count() > 0;
      summary.flow.reloadRestoredOrderCard = await isExactStatus(page.getByTestId("order-status"), "CANCELLED");
      summary.flow.languagePersisted = await page.getByRole("combobox", { name: "Genie response language" }).inputValue().catch(() => "") === "en";
      assertResult("desktop.reload.chat-history-restored", summary.flow.reloadRestoredChat);
      assertResult("desktop.reload.cancelled-order-card-restored", summary.flow.reloadRestoredOrderCard);
      assertResult("desktop.reload.language-persisted", summary.flow.languagePersisted);
      await capture(page, "/genie", "genie-cancelled-reload", DESKTOP, "desktop", { navigate: false });

      await page.goto(BASE_URL + "/orders", { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.getByTestId("order-list-item").first().waitFor({ state: "visible", timeout: 45000 }).catch(() => undefined);
      await page.waitForFunction(
        () => [...document.querySelectorAll('[data-testid="order-status"]')].some((node) => node.textContent?.trim() === "CANCELLED"),
        null,
        { timeout: 30000 }
      ).catch(() => undefined);
      summary.flow.ordersListedCancelled = await page.locator('[data-testid="order-status"]').evaluateAll(
        (nodes) => nodes.some((node) => node.textContent?.trim() === "CANCELLED")
      ).catch(() => false);
      assertResult("desktop.orders-list.cancelled-order-present", summary.flow.ordersListedCancelled);
      await capture(page, "/orders", "orders", DESKTOP, "desktop", { navigate: false });

      await page.goto(BASE_URL + "/orders/" + orderIdValue, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.getByTestId("order-status").waitFor({ state: "visible", timeout: 45000 }).catch(() => undefined);
      summary.flow.orderDetailListedCancelled = await isExactStatus(page.getByTestId("order-status"), "CANCELLED");
      assertResult("desktop.order-detail.cancelled-status", summary.flow.orderDetailListedCancelled);
      await capture(page, "/orders/" + orderIdValue, "order-details", DESKTOP, "desktop", { navigate: false });
    }

    await page.setViewportSize(MOBILE);
    await page.goto(BASE_URL + "/genie", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.locator(".tw-chat-composer").waitFor({ state: "visible", timeout: 45000 }).catch(() => undefined);
    const composer = page.locator(".tw-chat-composer");
    const textarea = composer.locator("textarea");
    summary.flow.mobileComposerVisible = await composer.isVisible().catch(() => false);
    summary.flow.mobileComposerUsable = summary.flow.mobileComposerVisible && await textarea.isEnabled().catch(() => false);
    if (summary.flow.mobileComposerVisible) {
      await textarea.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
    }
    summary.flow.mobileComposerNotCovered = summary.flow.mobileComposerVisible &&
      await textarea.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const visibleTop = Math.max(0, rect.top);
        const visibleBottom = Math.min(innerHeight, rect.bottom);
        if (visibleBottom <= visibleTop) return false;
        const x = Math.min(innerWidth - 1, Math.max(0, rect.left + rect.width / 2));
        const y = visibleTop + (visibleBottom - visibleTop) / 2;
        const hit = document.elementFromPoint(x, y);
        return Boolean(hit && (hit === element || element.contains(hit) || hit.closest(".tw-chat-composer")));
      });
    assertResult("mobile.composer.visible", summary.flow.mobileComposerVisible);
    assertResult("mobile.composer.usable", summary.flow.mobileComposerUsable);
    assertResult("mobile.composer.not-covered", summary.flow.mobileComposerNotCovered);
    await capture(page, "/genie", "genie-before-add", MOBILE, "mobile", { navigate: false, fullPage: false });
    summary.flow.mobileBeforeAddCaptured = true;

    if (dishId) {
      const beforeMobileAssistant = await page.locator(".tw-message-assistant").count();
      await textarea.fill("Add dish " + dishId + " to my cart only if its restaurant is open right now. Use the exact dish ID " + dishId + ".");
      await composer.getByRole("button", { name: /Send/i }).click({ timeout: 15000 });
      await page.waitForFunction(
        (before) => document.querySelectorAll(".tw-message-assistant").length > before,
        beforeMobileAssistant,
        { timeout: 60000 }
      ).catch(() => undefined);
      const mobileTrigger = page.locator(".tw-mobile-cart-trigger");
      await mobileTrigger.waitFor({ state: "visible", timeout: 45000 }).catch(() => undefined);
      await page.waitForFunction(
        () => /[1-9] items/.test(document.querySelector(".tw-mobile-cart-trigger")?.textContent ?? ""),
        null,
        { timeout: 45000 }
      ).catch(() => undefined);
      summary.flow.mobileAfterAddCaptured = await mobileTrigger.isVisible().catch(() => false) &&
        /[1-9] items/.test(await mobileTrigger.innerText().catch(() => ""));
      assertResult("mobile.cart.added-and-visible", summary.flow.mobileAfterAddCaptured);
      await capture(page, "/genie", "genie-after-add", MOBILE, "mobile", { navigate: false, fullPage: false });

      if (await mobileTrigger.isVisible().catch(() => false)) {
        await mobileTrigger.click({ timeout: 15000 });
        const sheet = page.locator(".tw-mobile-cart-sheet");
        summary.flow.mobileCartOpened = await sheet.isVisible().catch(() => false);
        assertResult("mobile.cart-sheet.open", summary.flow.mobileCartOpened);
        await page.waitForTimeout(200);
        const sheetShot = path.join(OUTPUT, "genie-cart-sheet-mobile.png");
        await page.screenshot({ path: sheetShot, fullPage: false, animations: "disabled" });
        summary.captures.push(path.relative(process.cwd(), sheetShot).replace(/\\/g, "/"));

        const mobilePreview = sheet.getByRole("button", { name: /Preview order/i });
        if (await mobilePreview.isEnabled().catch(() => false)) {
          const previewResponsePromise = page.waitForResponse(
            (response) => response.url().includes("/api/cart/preview") && response.request().method() === "POST",
            { timeout: 30000 }
          );
          await mobilePreview.click({ timeout: 15000 });
          await previewResponsePromise;
          summary.flow.mobilePreviewClicked = true;
          const confirm = page.getByTestId("confirm-order");
          await confirm.waitFor({ state: "visible", timeout: 30000 }).catch(() => undefined);
          summary.flow.mobilePreviewCardObserved = await confirm.isVisible().catch(() => false);
          if (summary.flow.mobilePreviewCardObserved) {
            await confirm.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
            await page.evaluate(() => document.getAnimations().forEach((animation) => animation.finish()));
            summary.flow.mobilePreviewHitTest = await confirm.evaluate((node) => {
              const rect = node.getBoundingClientRect();
              const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
              return {
                ownButton: hit === node || node.contains(hit),
                cartOverlayPresent: Boolean(document.querySelector(".tw-mobile-cart-overlay")),
                target: hit?.tagName ?? null
              };
            });
          }
          assertResult("mobile.preview.card-visible", summary.flow.mobilePreviewCardObserved);
          assertResult("mobile.preview.not-intercepted", Boolean(summary.flow.mobilePreviewHitTest?.ownButton) &&
            !summary.flow.mobilePreviewHitTest?.cartOverlayPresent, summary.flow.mobilePreviewHitTest);
          await capture(page, "/genie", "genie-mobile-preview", MOBILE, "mobile", { navigate: false, fullPage: false });
          await page.getByRole("button", { name: /Dismiss/i }).click().catch(() => {});
        } else {
          assertResult("mobile.preview.enabled", false, "Mobile Preview button was disabled.");
        }
      }
    } else {
      summary.flow.mobileAfterAddCaptured = false;
      summary.flow.mobileAvailability = "No test dish was eligible at the captured IST time; mobile add/Preview skipped fail-closed.";
    }

    await page.goto(BASE_URL + "/orders", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.locator('[data-testid="order-list-item"]').first().waitFor({ state: "visible", timeout: 45000 }).catch(() => undefined);
    summary.flow.mobileOrdersListedCancelled = await page.locator('[data-testid="order-status"]').evaluateAll(
      (nodes) => nodes.some((node) => node.textContent?.trim() === "CANCELLED")
    ).catch(() => false);
    assertResult("mobile.orders.cancelled-order-present", summary.flow.mobileOrdersListedCancelled);
    await capture(page, "/orders", "orders", MOBILE, "mobile", { navigate: false, fullPage: true });
    const mobileOrderId = typeof summary.flow.orderId === "string"
      ? summary.flow.orderId.replace("Order ID:", "").trim()
      : "";
    if (mobileOrderId) {
      await page.goto(BASE_URL + "/orders/" + mobileOrderId, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.getByTestId("order-status").waitFor({ state: "visible", timeout: 45000 }).catch(() => undefined);
      await capture(page, "/orders/" + mobileOrderId, "order-details", MOBILE, "mobile", { navigate: false, fullPage: true });
    }
  } catch (error) {
    summary.fatalError = error instanceof Error ? error.name + ": " + error.message : String(error);
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
    summary.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(OUTPUT, "capture-summary.json"), JSON.stringify(summary, null, 2));
  }
}
main().then(() => {
  console.log(JSON.stringify(summary, null, 2));
  if (summary.fatalError || summary.assertionFailures.length) process.exitCode = 1;
})
  .catch((error) => { console.error(error); process.exitCode = 1; });