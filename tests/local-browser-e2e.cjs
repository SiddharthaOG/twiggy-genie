const { chromium } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

(async () => {
  const baseURL = process.env.BASE_URL || "http://localhost:3000";
  const stamp = Date.now();
  const email = "e2e-" + stamp + "@example.test";
  const password = "TwiggyE2E!2026#";
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const evidence = { baseURL, email, startedAt: new Date().toISOString(), steps: [], consoleErrors: [], pageErrors: [] };
  page.on("console", msg => { if (msg.type() === "error") evidence.consoleErrors.push(msg.text()); });
  page.on("pageerror", err => evidence.pageErrors.push(err.message));
  try {
    await page.goto(baseURL + "/signup", { waitUntil: "domcontentloaded" });
    const submit = page.getByRole("button", { name: /create account/i });
    evidence.steps.push({ name: "signup_server_render", url: page.url(), disabledBeforeHydration: await submit.isDisabled() });
    await page.waitForFunction(() => {
      const b = [...document.querySelectorAll("button")].find(x => /create account/i.test(x.innerText));
      return !!b && !b.disabled;
    }, null, { timeout: 15000 });
    await page.getByLabel("Name").fill("Twiggy Local E2E");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByLabel("City").selectOption("Hyderabad");
    await page.getByLabel("Diet").selectOption("veg");
    await page.getByLabel(/Allergens/).fill("peanuts");
    await page.getByLabel(/Default budget/).fill("500");
    const signupResponse = page.waitForResponse(r => r.url().includes("/api/auth/signup") && r.request().method() === "POST");
    await submit.click();
    const signup = await signupResponse;
    await page.waitForURL("**/onboarding", { timeout: 20000 });
    const cookie = await context.cookies(baseURL);
    evidence.steps.push({ name: "signup_post", status: signup.status(), redirectedTo: page.url(), sessionCookiePresent: cookie.some(c => c.name === "twiggy_session"), sessionCookieHttpOnly: cookie.find(c => c.name === "twiggy_session")?.httpOnly });

    await page.getByLabel("Delivery address").fill("Local E2E, Hyderabad");
    await page.getByLabel("City").selectOption("Hyderabad");
    await page.getByLabel("Diet").selectOption("veg");
    await page.getByLabel("Allergens to avoid").fill("peanuts");
    await page.getByLabel(/Default budget/).fill("500");
    const profileResponse = page.waitForResponse(r => r.url().includes("/api/profile") && r.request().method() === "PATCH");
    await page.getByRole("button", { name: /save food profile/i }).click();
    const profile = await profileResponse;
    await page.waitForURL("**/genie", { timeout: 20000 });
    evidence.steps.push({ name: "onboarding_save", status: profile.status(), redirectedTo: page.url() });

    const logout = await page.evaluate(async () => {
      const r = await fetch("/api/auth/logout", { method: "POST" });
      return { status: r.status, body: await r.json() };
    });
    evidence.steps.push({ name: "logout", status: logout.status });
    await page.goto(baseURL + "/login", { waitUntil: "domcontentloaded" });
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    const loginResponse = page.waitForResponse(r => r.url().includes("/api/auth/login") && r.request().method() === "POST");
    await page.getByRole("button", { name: /^log in/i }).click();
    const login = await loginResponse;
    await page.waitForURL("**/genie", { timeout: 20000 });
    evidence.steps.push({ name: "login_post", status: login.status(), redirectedTo: page.url() });

    const sessionResponse = await page.evaluate(async () => {
      const r = await fetch("/api/chat/session", { method: "POST" });
      return { status: r.status, body: await r.json() };
    });
    evidence.steps.push({ name: "authenticated_chat_session", status: sessionResponse.status, conversationId: sessionResponse.body.conversationId || null });
    await page.goto(baseURL + "/genie", { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("Tell Genie what you're craving…").waitFor({ timeout: 20000 });
    const emptyChatLayout = await page.locator(".tw-conversation-feed").evaluate((feed) => {
      const heading = feed.querySelector(".tw-empty-state h2");
      const feedRect = feed.getBoundingClientRect();
      const headingRect = heading?.getBoundingClientRect();
      return {
        scrollTop: feed.scrollTop,
        headingVisible: Boolean(headingRect && headingRect.top >= feedRect.top && headingRect.top < feedRect.bottom),
        headingTop: headingRect?.top ?? null,
        feedTop: feedRect.top
      };
    });
    if (emptyChatLayout.scrollTop > 1 || !emptyChatLayout.headingVisible) {
      throw new Error("Fresh Genie welcome content is not positioned at the top of the conversation feed: " + JSON.stringify(emptyChatLayout));
    }
    evidence.steps.push({ name: "genie_render", url: page.url(), composerVisible: true, emptyChatLayout });

    await page.screenshot({ path: path.join(__dirname, "../reports/local-e2e-genie.png"), fullPage: true });
    evidence.finishedAt = new Date().toISOString();
    evidence.status = "AUTH_UI_PASS_CHAT_ACCEPTANCE_PENDING";
    fs.writeFileSync(path.join(__dirname, "../reports/local-browser-e2e.json"), JSON.stringify(evidence, null, 2));
    console.log(JSON.stringify(evidence, null, 2));
  } catch (error) {
    evidence.finishedAt = new Date().toISOString();
    evidence.status = "FAIL";
    evidence.error = error instanceof Error ? error.message : String(error);
    try { await page.screenshot({ path: path.join(__dirname, "../reports/local-e2e-failure.png"), fullPage: true }); } catch {}
    fs.writeFileSync(path.join(__dirname, "../reports/local-browser-e2e.json"), JSON.stringify(evidence, null, 2));
    console.log(JSON.stringify(evidence, null, 2));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();