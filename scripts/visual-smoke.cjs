const { chromium } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

(async () => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("Visual smoke requires DATABASE_URL for a disposable Preview/test database.");

  const databaseHost = databaseUrl.split("@").pop().split("/")[0].split(":")[0].toLowerCase();
  const allowedHosts = (process.env.VISUAL_SMOKE_ALLOWED_DATABASE_HOSTS || "")
    .split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
  if (!allowedHosts.includes(databaseHost)) {
    throw new Error("Refusing visual smoke: database host \"" + databaseHost + "\" is not in VISUAL_SMOKE_ALLOWED_DATABASE_HOSTS.");
  }
  if (process.env.VISUAL_SMOKE_ALLOW_DB_WRITES !== "1") {
    throw new Error("Visual smoke creates one synthetic Preview account. Set VISUAL_SMOKE_ALLOW_DB_WRITES=1 only after confirming the allowlisted DB is disposable.");
  }

  const baseURL = process.env.BASE_URL || "http://127.0.0.1:3010";
  const outDir = path.resolve("reports/visual-smoke-2026-12-28");
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const report = {
    baseURL,
    databaseHost,
    capturedAt: new Date().toISOString(),
    viewports: [],
    webglChecks: [],
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    httpErrors: [],
    signupStatus: null,
    profileStatus: null,
    accountEmail: null,
    commerceFlow: null
  };

  page.on("console", message => {
    if (message.type() === "error") report.consoleErrors.push(message.text());
  });
  page.on("pageerror", error => report.pageErrors.push(error.message));
  page.on("requestfailed", request => {
    const error = request.failure()?.errorText ?? "unknown";
    if (error !== "net::ERR_ABORTED") report.failedRequests.push({ url: request.url(), error });
  });
  page.on("response", response => {
    if (response.status() >= 400) report.httpErrors.push({ status: response.status(), url: response.url() });
  });

  const viewports = [
    { name: "desktop-1440", width: 1440, height: 900 },
    { name: "laptop-1280", width: 1280, height: 800 },
    { name: "mobile-390", width: 390, height: 844 },
    { name: "mobile-360", width: 360, height: 800 }
  ];
  const email = "visual-" + Date.now() + "@example.test";
  const password = "TwiggyVisual!2026#";
  report.accountEmail = email;

  const inspectWebGL = async (route, viewport) => {
    const expectedMode = route === "/" ? "landing" : "concierge";
    await page.waitForFunction(
      expected => {
        const backdrop = document.querySelector("[data-component='ambient-backdrop']");
        return backdrop?.dataset.bgMode === expected && backdrop?.dataset.webglReady === "true";
      },
      expectedMode,
      { timeout: 15000 }
    );
    const result = await page.evaluate(() => {
      const canvas = document.querySelector("canvas[data-component='webgl-grid']");
      const backdrop = document.querySelector("[data-component='ambient-backdrop']");
      let gl = null;
      try { gl = canvas?.getContext("webgl2") ?? null; } catch { /* unavailable */ }
      const rect = canvas?.getBoundingClientRect();
      return {
        canvasPresent: Boolean(canvas),
        webgl2: Boolean(gl),
        contextLost: gl?.isContextLost() ?? null,
        version: gl?.getParameter(gl.VERSION) ?? null,
        renderer: gl?.getParameter(gl.RENDERER) ?? null,
        ready: backdrop?.dataset.webglReady ?? null,
        mode: canvas?.dataset.mode ?? null,
        plane: canvas?.dataset.plane ?? null,
        cameraDistance: Number(canvas?.dataset.cameraDistance ?? 0),
        canvasRect: rect ? {
          x: Math.round(rect.x), y: Math.round(rect.y),
          width: Math.round(rect.width), height: Math.round(rect.height)
        } : null,
        backingSize: canvas ? { width: canvas.width, height: canvas.height } : null
      };
    });
    report.webglChecks.push({ route, name: viewport.name, expectedWidth: viewport.width, expectedHeight: viewport.height, ...result });
    return result;
  };

  try {
    for (const viewport of viewports) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto(baseURL + "/", { waitUntil: "networkidle", timeout: 60000 });
      await inspectWebGL("/", viewport);
      await page.screenshot({
        path: path.join(outDir, "landing-" + viewport.name + ".png"),
        fullPage: true,
        animations: "disabled"
      });

      const landing = await page.evaluate(() => ({
        viewport: { width: innerWidth, height: innerHeight },
        documentWidth: document.documentElement.scrollWidth,
        bodyWidth: document.body.scrollWidth,
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
        mainRect: (() => {
          const element = document.querySelector("main");
          if (!element) return null;
          const rect = element.getBoundingClientRect();
          return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
        })()
      }));
      report.viewports.push({ route: "/", name: viewport.name, ...landing });
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(baseURL + "/signup", { waitUntil: "networkidle", timeout: 60000 });
    await page.getByLabel("Name").fill("Twiggy Visual QA");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByLabel("City").selectOption("Hyderabad");
    await page.getByLabel("Diet").selectOption("veg");
    await page.getByLabel(/Allergens/).fill("peanuts");
    await page.getByLabel(/Default budget/).fill("500");

    const signupResponse = page.waitForResponse(response =>
      response.url().includes("/api/auth/signup") && response.request().method() === "POST"
    );
    await page.getByRole("button", { name: /create account/i }).click();
    report.signupStatus = (await signupResponse).status();
    await page.waitForURL("**/onboarding", { timeout: 20000 });

    await page.getByLabel("Delivery address").fill("Visual QA, Hyderabad");
    await page.getByLabel("City").selectOption("Hyderabad");
    await page.getByLabel("Diet").selectOption("veg");
    await page.getByLabel("Allergens to avoid").fill("peanuts");
    await page.getByLabel(/Default budget/).fill("500");

    const profileResponse = page.waitForResponse(response =>
      response.url().includes("/api/profile") && response.request().method() === "PATCH"
    );
    await page.getByRole("button", { name: /save food profile/i }).click();
    report.profileStatus = (await profileResponse).status();
    await page.waitForURL("**/genie", { timeout: 20000 });

    for (const viewport of viewports) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto(baseURL + "/genie", { waitUntil: "networkidle", timeout: 60000 });
      await page.getByPlaceholder("Tell Genie what you're craving…").waitFor({ timeout: 15000 });
      await inspectWebGL("/genie", viewport);
      await page.waitForTimeout(400);
      await page.screenshot({
        path: path.join(outDir, "genie-" + viewport.name + ".png"),
        fullPage: true,
        animations: "disabled"
      });

      const genie = await page.evaluate(() => {
        const feed = document.querySelector(".tw-conversation-feed");
        const composer = document.querySelector(".tw-chat-composer");
        const textarea = composer?.querySelector("textarea");
        const send = composer?.querySelector("button[type=submit]");
        const workspace = document.querySelector(".tw-genie-workspace");
        const chat = document.querySelector(".tw-chat-panel");
        const basketWrapper = workspace?.children[1];
        const basket = document.querySelector("#tw-basket-panel");
        const rect = element => {
          if (!element) return null;
          const value = element.getBoundingClientRect();
          return {
            x: Math.round(value.x), y: Math.round(value.y),
            right: Math.round(value.right), bottom: Math.round(value.bottom),
            width: Math.round(value.width), height: Math.round(value.height)
          };
        };
        const heights = [workspace, chat, basketWrapper, basket].map(element =>
          element && getComputedStyle(element).display !== "none" ? element.getBoundingClientRect().height : 0
        );
        const desktop = innerWidth >= 1280;
        const columnsAligned = !desktop || (
          heights.every(height => height > 0) &&
          Math.max(...heights) - Math.min(...heights) <= 2
        );
        return {
          viewport: { width: innerWidth, height: innerHeight },
          documentWidth: document.documentElement.scrollWidth,
          bodyWidth: document.body.scrollWidth,
          horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
          feed: rect(feed),
          composer: rect(composer),
          composerVisible: Boolean(composer) && rect(composer).bottom <= innerHeight + 1,
          composerControlsVisible: Boolean(textarea && send) &&
            rect(textarea).y >= 0 && rect(textarea).bottom <= innerHeight + 1 &&
            rect(send).bottom <= innerHeight + 1,
          feedScrollable: Boolean(feed) && feed.scrollHeight > feed.clientHeight &&
            getComputedStyle(feed).overflowY === "auto",
          welcomeVisible: (() => {
            const heading = feed?.querySelector(".tw-empty-state h2");
            if (!heading) return false;
            const headingRect = heading.getBoundingClientRect();
            const feedRect = feed.getBoundingClientRect();
            return headingRect.top >= feedRect.top && headingRect.top < feedRect.bottom;
          })(),
          columnsAligned,
          columnHeights: heights.map(Math.round)
        };
      });
      report.viewports.push({ route: "/genie", name: viewport.name, ...genie });

      await page.getByRole("button", { name: "Browse kitchens" }).click();
      await page.getByRole("heading", { name: "Explore menus" }).waitFor({ timeout: 15000 });
      const discovery = await page.evaluate(() => {
        const panel = [...document.querySelectorAll(".tw-chat-panel section")]
          .find(section => section.querySelector("h2")?.textContent?.trim() === "Explore menus");
        const chat = document.querySelector(".tw-chat-panel");
        const scrollArea = panel?.lastElementChild;
        const panelRect = panel?.getBoundingClientRect();
        const chatRect = chat?.getBoundingClientRect();
        const scrollStyles = scrollArea ? getComputedStyle(scrollArea) : null;
        return {
          panelPresent: Boolean(panel),
          panelFitsChat: Boolean(panelRect && chatRect) &&
            panelRect.top >= chatRect.top && panelRect.bottom <= chatRect.bottom + 1,
          panelHeight: panelRect ? Math.round(panelRect.height) : 0,
          scrollAreaHeight: scrollArea ? Math.round(scrollArea.getBoundingClientRect().height) : 0,
          scrollEnabled: Boolean(scrollArea) && scrollStyles?.overflowY === "auto"
        };
      });
      report.viewports.push({ route: "/genie/discovery", name: viewport.name, ...discovery });
      await page.screenshot({
        path: path.join(outDir, "discovery-" + viewport.name + ".png"),
        fullPage: true,
        animations: "disabled"
      });

      if (viewport.name === "desktop-1440") {
        const openKitchen = page.locator(".tw-chat-panel article").filter({ hasText: "Open now" }).first();
        await openKitchen.waitFor({ timeout: 15000 });
        const kitchenName = (await openKitchen.locator("h3").textContent())?.trim() ?? "unknown kitchen";
        await openKitchen.getByRole("button", { name: /explore menu/i }).click();
        await page.getByRole("button", { name: /all kitchens/i }).waitFor({ timeout: 15000 });
        const addButton = page.locator(".tw-chat-panel button:enabled").filter({ hasText: /^Add$/ }).first();
        await addButton.waitFor({ timeout: 15000 });
        const addResponse = page.waitForResponse(response =>
          response.url().includes("/api/cart") && response.request().method() === "PATCH"
        );
        await addButton.click();
        const addResult = await addResponse;
        const basket = page.locator("#tw-basket-panel");
        await basket.getByText("1 item", { exact: true }).waitFor({ timeout: 15000 });
        const increase = basket.locator("button[aria-label^='Increase ']").first();
        const increaseResponse = page.waitForResponse(response =>
          response.url().includes("/api/cart") && response.request().method() === "PATCH"
        );
        await increase.click();
        const increaseResult = await increaseResponse;
        await basket.getByText("2 items", { exact: true }).waitFor({ timeout: 15000 });
        const decrease = basket.locator("button[aria-label^='Decrease ']").first();
        const decreaseResponse = page.waitForResponse(response =>
          response.url().includes("/api/cart") && response.request().method() === "PATCH"
        );
        await decrease.click();
        const decreaseResult = await decreaseResponse;
        await basket.getByText("1 item", { exact: true }).waitFor({ timeout: 15000 });
        report.commerceFlow = {
          kitchenName,
          addStatus: addResult.status(),
          quantityIncreaseStatus: increaseResult.status(),
          quantityDecreaseStatus: decreaseResult.status(),
          finalItemCount: "1 item",
          previewOrderButtonEnabled: await basket.getByRole("button", { name: /preview order/i }).isEnabled()
        };
      }
    }

    const reducedContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce"
    });
    const reducedPage = await reducedContext.newPage();
    reducedPage.on("console", message => {
      if (message.type() === "error") report.consoleErrors.push(message.text());
    });
    reducedPage.on("pageerror", error => report.pageErrors.push(error.message));
    await reducedPage.goto(baseURL + "/", { waitUntil: "networkidle", timeout: 60000 });
    await reducedPage.waitForFunction(() => [...document.querySelectorAll("[data-component]")].some(element => element.dataset.component === "ambient-backdrop" && element.dataset.webglReady === "true"), { timeout: 15000 });
    const reducedMotion = await reducedPage.evaluate(() => {
      const canvas = document.querySelector("canvas[data-component='webgl-grid']");
      const backdrop = document.querySelector("[data-component='ambient-backdrop']");
      let gl = null;
      try { gl = canvas?.getContext("webgl2") ?? null; } catch { /* unavailable */ }
      return {
        preferenceHonored: matchMedia("(prefers-reduced-motion: reduce)").matches,
        webgl2: Boolean(gl),
        ready: backdrop?.dataset.webglReady ?? null
      };
    });
    report.reducedMotion = reducedMotion;
    await reducedPage.screenshot({
      path: path.join(outDir, "landing-reduced-motion.png"),
      fullPage: true,
      animations: "disabled"
    });
    await reducedContext.close();

    const webglPass = report.webglChecks.length === viewports.length * 2 &&
      report.webglChecks.every(check =>
        check.canvasPresent && check.webgl2 && !check.contextLost && check.ready === "true" &&
        check.mode === (check.route === "/" ? "landing" : "concierge") &&
        check.plane === "yz" && check.cameraDistance >= 52 &&
        check.canvasRect?.x === 0 && check.canvasRect?.y === 0 &&
        check.canvasRect?.width === check.expectedWidth && check.canvasRect?.height === check.expectedHeight
      );
    const viewportPass = report.viewports.every(viewport =>
      !viewport.horizontalOverflow &&
      (viewport.route !== "/genie" || (
        viewport.composerVisible && viewport.composerControlsVisible &&
        viewport.welcomeVisible && viewport.feedScrollable && viewport.columnsAligned
      )) &&
      (viewport.route !== "/genie/discovery" || (
        viewport.panelPresent && viewport.panelFitsChat && viewport.scrollEnabled
      ))
    );
    report.status =
      report.signupStatus === 201 &&
      report.profileStatus === 200 &&
      webglPass &&
      viewportPass &&
      report.reducedMotion?.preferenceHonored &&
      report.reducedMotion?.webgl2 &&
      report.reducedMotion?.ready === "true" &&
      report.commerceFlow?.addStatus >= 200 && report.commerceFlow?.addStatus < 300 &&
      report.commerceFlow?.quantityIncreaseStatus >= 200 && report.commerceFlow?.quantityIncreaseStatus < 300 &&
      report.commerceFlow?.quantityDecreaseStatus >= 200 && report.commerceFlow?.quantityDecreaseStatus < 300 &&
      report.commerceFlow?.previewOrderButtonEnabled === true &&
      report.consoleErrors.length === 0 &&
      report.pageErrors.length === 0 &&
      report.failedRequests.length === 0 &&
      report.httpErrors.length === 0
        ? "PASS"
        : "FAIL";
  } catch (error) {
    report.status = "FAIL";
    report.error = error instanceof Error ? error.message : String(error);
  } finally {
    report.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    await browser.close();
  }

  if (report.status !== "PASS") process.exitCode = 1;
})();
