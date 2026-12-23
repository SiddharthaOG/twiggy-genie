const { chromium } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
require("dotenv").config({ path: path.resolve(process.cwd(), ".env.local") });
const postgresModule = require("postgres");
const postgres = postgresModule.default || postgresModule;

function assertProfile(p, stage) {
  const allergens = Array.isArray(p.allergens) ? p.allergens.map((x) => String(x).toLowerCase()) : [];
  if (p.city !== "Hyderabad" || p.diet !== "veg" || !allergens.includes("peanuts") || Number(p.defaultBudget) !== 500) {
    throw new Error(stage + " profile assertion failed: city/diet/allergens/budget mismatch.");
  }
}
function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = /password|token|secret|authorization|cookie|api.?key/i.test(key) ? "[REDACTED]" : redact(item);
    }
    return out;
  }
  return value;
}
function safeBody(raw) {
  if (!raw) return "";
  try { return JSON.stringify(redact(JSON.parse(raw))).slice(0, 20000); }
  catch { return String(raw).slice(0, 20000); }
}
function safeHeaders(headers) {
  const out = {};
  for (const [key, value] of Object.entries(headers)) {
    const name = key.toLowerCase();
    if (name === "cookie") {
      const names = value.split(";").map((part) => part.trim().split("=")[0]).filter(Boolean);
      out.cookie = { present: Boolean(value), names, length: value.length };
    } else if (name === "authorization" || name === "set-cookie") out[name] = "[REDACTED]";
    else out[name] = value;
  }
  return out;
}
function cookieFingerprint(headers) {
  const raw = headers.cookie ?? "";
  return {
    cookieNames: raw.split(";").map((part) => part.trim().split("=")[0]).filter(Boolean),
    sessionCookiePresent: raw.includes("twiggy_session="),
    sessionFingerprint: raw ? crypto.createHash("sha256").update(raw).digest("hex").slice(0, 12) : null
  };
}
(async () => {
  const base = process.env.BASE_URL || "http://localhost:3000";
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const email = "commerce-low-" + Date.now() + "@example.test";
  const password = "TwiggyE2E!2026#";
  const diagnosticDir = path.join(__dirname, "../reports/diagnostics", "cart-success-" + stamp);
  fs.mkdirSync(diagnosticDir, { recursive: true });
  const neon = process.env.DATABASE_URL ? postgres(process.env.DATABASE_URL, { max: 1, prepare: false }) : null;
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const ev = {
    scenario: "A_low_value",
    email,
    provider: process.env.LLM_PROVIDER || "groq",
    model: process.env.LLM_PROVIDER === "gemini"
      ? (process.env.GEMINI_MODEL || "gemini-4-hydrogen")
      : (process.env.LLM_MODEL || "openai/gpt-oss-120b"),
    steps: [],
    errors: [],
    cartNetwork: [],
    diagnosticDir
  };
  const targets = ["/api/cart", "/api/chat", "/api/auth", "/api/session", "/api/orders"];
  const network = [];
  const networkTasks = [];
  const consoleLines = [];
  let userId = null;
  let orderId = null;

  page.on("request", (req) => {
    if (!targets.some((target) => req.url().includes(target))) return;
    const task = (async () => {
      const headers = await req.allHeaders();
      const item = {
        event: "request", at: new Date().toISOString(), method: req.method(), url: req.url(),
        headers: safeHeaders(headers), body: safeBody(req.postData() || "")
      };
      network.push(item);
      if ((req.url().includes("/api/cart") && req.method() === "GET") ||
          (req.url().includes("/api/chat") && req.method() === "POST")) {
        ev.cartNetwork.push({ kind: req.url().includes("/api/chat") ? "chat" : "cart", ...cookieFingerprint(headers) });
      }
    })();
    networkTasks.push(task);
  });
  page.on("response", (res) => {
    if (!targets.some((target) => res.url().includes(target))) return;
    const task = (async () => {
      const requestHeaders = await res.request().allHeaders();
      const responseHeaders = await res.allHeaders();
      let body = "";
      let captureTimer;
      try {
        const completed = await Promise.race([
          res.finished().then(() => true),
          new Promise((resolve) => { captureTimer = setTimeout(() => resolve(false), 15000); })
        ]);
        if (captureTimer) clearTimeout(captureTimer);
        body = completed ? await res.text() : "[stream response did not finish within 15 seconds]";
      } catch (error) { if (captureTimer) clearTimeout(captureTimer); body = "[unavailable: " + String(error).slice(0, 200) + "]"; }
      network.push({
        event: "response", at: new Date().toISOString(), method: res.request().method(), url: res.url(),
        requestHeaders: safeHeaders(requestHeaders), status: res.status(),
        responseHeaders: safeHeaders(responseHeaders), body: safeBody(body)
      });
    })();
    networkTasks.push(task);
  });
  page.on("requestfailed", (req) => {
    if (!targets.some((target) => req.url().includes(target))) return;
    network.push({ event: "requestfailed", method: req.method(), url: req.url(), failure: req.failure()?.errorText ?? "unknown" });
  });
  page.on("pageerror", (error) => consoleLines.push("[pageerror] " + error.stack));
  page.on("console", (message) => consoleLines.push("[" + message.type() + "] " + message.text()));

  async function capture(label) {
    const asideText = await page.locator("aside").first().innerText().catch(() => "[no aside]");
    fs.writeFileSync(path.join(diagnosticDir, label + "-dom.txt"),
      "=== CART PANEL INNER TEXT ===\n" + asideText + "\n\n=== FULL DOM ===\n" + await page.content());
    await page.screenshot({ path: path.join(diagnosticDir, label + ".png"), fullPage: true });
    return asideText;
  }
  async function neonCart() {
    return neon`select c.id as cart_id, c.status, ci.dish_id, ci.quantity, ci.unit_price
      from carts c left join cart_items ci on ci.cart_id = c.id
      where c.user_id = ${userId} and c.status = 'ACTIVE'`;
  }

  try {
    if (!neon) throw new Error("DATABASE_URL is required for Neon evidence.");
    await page.goto(base + "/signup");
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some((button) => /create account/i.test(button.innerText) && !button.disabled), null, { timeout: 20000 });
    await page.getByLabel("Name").fill("Twiggy Commerce Low");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByLabel("City").selectOption("Hyderabad");
    await page.getByLabel("Diet").selectOption("veg");
    await page.getByLabel(/Allergens/).fill("peanuts");
    await page.getByLabel(/Default budget/).fill("500");

    const profileLoadPromise = page.waitForResponse((r) => r.url().includes("/api/profile") && r.request().method() === "GET", { timeout: 30000 });
    const signupPromise = page.waitForResponse((r) => r.url().includes("/api/auth/signup") && r.request().method() === "POST");
    await page.getByRole("button", { name: /create account/i }).click();
    const signup = await signupPromise;
    if (signup.status() !== 303 && signup.status() !== 201) throw new Error("Signup status " + signup.status());
    await page.waitForURL("**/onboarding");
    const profileLoad = await profileLoadPromise;
    if (!profileLoad.ok()) throw new Error("Profile hydration GET status " + profileLoad.status());
    const loadedProfile = await profileLoad.json();
    assertProfile(loadedProfile, "hydrated");
    const uiProfile = {
      city: await page.getByLabel("City").inputValue(),
      diet: await page.getByLabel("Diet").inputValue(),
      allergens: await page.getByLabel(/Allergens/).inputValue(),
      budget: await page.getByLabel(/Default budget/).inputValue()
    };
    if (uiProfile.city !== "Hyderabad" || uiProfile.diet !== "veg" || !/peanuts/i.test(uiProfile.allergens) || Number(uiProfile.budget) !== 500) {
      throw new Error("Onboarding form did not hydrate the saved profile values.");
    }
    const profilePatchPromise = page.waitForResponse((r) => r.url().includes("/api/profile") && r.request().method() === "PATCH");
    await page.getByRole("button", { name: /save food profile/i }).click();
    const profilePatch = await profilePatchPromise;
    if (!profilePatch.ok()) throw new Error("Profile PATCH status " + profilePatch.status());
    await page.waitForURL("**/genie");
    const persistedProfile = await page.evaluate(async () => {
      const response = await fetch("/api/profile", { cache: "no-store" });
      return { status: response.status, body: await response.json() };
    });
    if (persistedProfile.status !== 200) throw new Error("Persisted profile GET status " + persistedProfile.status);
    assertProfile(persistedProfile.body, "persisted");
    const [user] = await neon`select id from users where email = ${email} limit 1`;
    if (!user?.id) throw new Error("Could not find the synthetic Neon user.");
    userId = user.id;
    ev.steps.push({ name: "signup_onboarding", signupStatus: signup.status(), profileStatus: profilePatch.status(), profile: persistedProfile.body });

    const prompt = "Hyderabad mein kuch spicy vegetarian chahiye under 300, peanuts bilkul nahi. Search karo, suitable dish batao aur ek portion cart mein add kar do.";
    await page.getByPlaceholder("Tell Genie what you're craving…").fill(prompt);
    const chatPromise = page.waitForResponse((r) => r.url().includes("/api/chat") && r.request().method() === "POST", { timeout: 180000 });
    await page.getByRole("button", { name: /send/i }).click();
    const chat = await chatPromise;
    let streamTimer;
    const streamFinished = await Promise.race([
      chat.finished().then(() => true),
      new Promise((resolve) => { streamTimer = setTimeout(() => resolve(false), 180000); })
    ]);
    if (streamTimer) clearTimeout(streamTimer);
    if (!streamFinished) throw new Error("Chat stream did not finish within 180 seconds; provider may have closed or stalled the stream.");
    await page.waitForFunction(() => !document.body.innerText.includes("Genie is thinking…"), null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    const transcript = await page.locator("main").innerText();
    ev.steps.push({ name: "chat", httpStatus: chat.status(), transcript: transcript.slice(-4500) });
    if (/LLM_QUOTA_EXCEEDED|provider quota is unavailable|billing limits/i.test(transcript)) {
      ev.status = "PROVIDER_QUOTA";
      throw new Error("PROVIDER_QUOTA: chat stopped before a successful tool result.");
    }
    await capture("chat-after");

    const postChat = await page.evaluate(async () => {
      const response = await fetch("/api/cart", { cache: "no-store", credentials: "same-origin" });
      return { status: response.status, body: await response.json() };
    });
    ev.steps.push({ name: "cart_get_post_chat", ...postChat });
    if (postChat.status !== 200) throw new Error("GET /api/cart post-chat returned HTTP " + postChat.status);
    const item = postChat.body?.cart?.items?.find((candidate) => candidate.dish_id === "D1731");
    if (!item) throw new Error("GET /api/cart post-chat did not return D1731: " + JSON.stringify(postChat.body));
    if (item.quantity !== 1 || item.unit_price !== 270) throw new Error("D1731 quantity/price mismatch: " + JSON.stringify(item));
    const neonAfterChat = await neonCart();
    fs.writeFileSync(path.join(diagnosticDir, "neon-after-chat.txt"), JSON.stringify(neonAfterChat, null, 2));
    if (!neonAfterChat.some((row) => row.dish_id === "D1731" && Number(row.quantity) === 1 && Number(row.unit_price) === 270)) {
      throw new Error("Neon active cart does not contain D1731 ×1 ₹270.");
    }
    await page.waitForFunction((name) => Boolean(document.querySelector("aside")?.innerText.includes(name)), postChat.body.cart.items.find((candidate) => candidate.dish_id === "D1731").name, { timeout: 30000 });
    const panelBeforeReload = await page.locator("aside").first().innerText();
    ev.steps.push({ name: "cart_panel_before_reload", text: panelBeforeReload });
    if (!panelBeforeReload.includes(item.name)) throw new Error("CartPanel did not display D1731 before reload.");
    if (await page.getByRole("button", { name: /preview order/i }).isDisabled()) throw new Error("Preview is disabled while the authoritative cart contains D1731.");

    await page.reload();
    await page.waitForFunction((name) => Boolean(document.querySelector("aside")?.innerText.includes(name)), item.name, { timeout: 30000 });
    const panelAfterReload = await page.locator("aside").first().innerText();
    const postReload = await page.evaluate(async () => {
      const response = await fetch("/api/cart", { cache: "no-store", credentials: "same-origin" });
      return { status: response.status, body: await response.json() };
    });
    ev.steps.push({ name: "cart_after_reload", panel: panelAfterReload, cart: postReload });
    if (postReload.status !== 200 || !postReload.body?.cart?.items?.some((candidate) => candidate.dish_id === "D1731")) {
      throw new Error("GET /api/cart did not retain D1731 after reload.");
    }
    if (!panelAfterReload.includes(item.name)) throw new Error("CartPanel did not retain D1731 after reload.");
    if (await page.getByRole("button", { name: /preview order/i }).isDisabled()) throw new Error("Preview is disabled after reload.");
    await capture("chat-after-reload");

    const chatCookie = ev.cartNetwork.find((entry) => entry.kind === "chat")?.sessionFingerprint;
    const cartCookie = ev.cartNetwork.find((entry) => entry.kind === "cart")?.sessionFingerprint;
    ev.steps.push({ name: "session_cookie_comparison", sameSession: Boolean(chatCookie && cartCookie && chatCookie === cartCookie), chatFingerprint: chatCookie, cartFingerprint: cartCookie });
    if (!chatCookie || !cartCookie || chatCookie !== cartCookie) throw new Error("Chat and cart requests did not use the same session cookie.");

    await page.getByRole("button", { name: /preview order/i }).click();
    await page.getByText("Order preview").waitFor({ timeout: 30000 });
    const previewText = await page.locator("main").innerText();
    ev.steps.push({ name: "preview", text: previewText.slice(-2000) });
    if (!previewText.includes("270")) throw new Error("Order preview did not show the expected ₹270 total.");
    await page.getByRole("button", { name: /yes, place order/i }).click();
    await page.getByText(/your order is placed/i).waitFor({ timeout: 30000 });

    const orders = await page.evaluate(async () => {
      const response = await fetch("/api/orders", { cache: "no-store" });
      return { status: response.status, body: await response.json() };
    });
    if (orders.status !== 200 || !orders.body.orders?.length) throw new Error("Order list did not return a placed order.");
    orderId = orders.body.orders[0].id;
    const orderRows = await neon`select o.id as order_id, o.total, o.cancelled_at, o.confirmation_id,
        c.used_at, oi.dish_id, oi.quantity, oi.unit_price
      from orders o
      join confirmations c on c.id = o.confirmation_id
      join order_items oi on oi.order_id = o.id
      where o.id = ${orderId} and o.user_id = ${userId}`;
    fs.writeFileSync(path.join(diagnosticDir, "neon-after-order.txt"), JSON.stringify(orderRows, null, 2));
    if (!orderRows.length || !orderRows.every((row) => row.used_at && row.dish_id === "D1731" && Number(row.quantity) === 1 && Number(row.unit_price) === 270)) {
      throw new Error("Neon confirmation/order/order_item proof failed.");
    }
    ev.steps.push({ name: "order_placed", orderId, orders: orders.body.orders, neon: orderRows });

    const track = await page.evaluate(async (id) => {
      const response = await fetch("/api/orders/" + id, { cache: "no-store" });
      return { status: response.status, body: await response.json() };
    }, orderId);
    const trackStatus = track.body?.status ?? track.body?.order?.status;
    if (track.status !== 200 || trackStatus !== "PLACED") throw new Error("Track did not return PLACED: " + JSON.stringify(track));
    ev.steps.push({ name: "track_placed", result: track });

    const cancel = await page.evaluate(async (id) => {
      const response = await fetch("/api/orders/" + id, { method: "DELETE" });
      return { status: response.status, body: await response.json() };
    }, orderId);
    const cancelStatus = cancel.body?.status ?? cancel.body?.order?.status;
    if (cancel.status !== 200 || cancelStatus !== "CANCELLED") throw new Error("Cancel did not return CANCELLED: " + JSON.stringify(cancel));
    const cancelledRows = await neon`select o.id as order_id, o.total, o.cancelled_at, c.used_at,
        oi.dish_id, oi.quantity, oi.unit_price
      from orders o
      join confirmations c on c.id = o.confirmation_id
      join order_items oi on oi.order_id = o.id
      where o.id = ${orderId} and o.user_id = ${userId}`;
    fs.writeFileSync(path.join(diagnosticDir, "neon-after-cancel.txt"), JSON.stringify(cancelledRows, null, 2));
    if (!cancelledRows.length || !cancelledRows.every((row) => row.used_at && row.cancelled_at && row.dish_id === "D1731")) {
      throw new Error("Neon cancellation/used confirmation proof failed.");
    }
    ev.steps.push({ name: "cancelled", result: cancel, neon: cancelledRows });
    ev.status = "LOW_VALUE_FLOW_COMPLETE";
  } catch (error) {
    if (ev.status !== "PROVIDER_QUOTA") ev.status = "FAIL";
    ev.error = error instanceof Error ? error.message : String(error);
    try { await capture("failure"); } catch {}
    if (userId && neon) {
      try {
        const rows = await neon`select c.id as cart_id, c.status, ci.dish_id, ci.quantity, ci.unit_price
          from carts c left join cart_items ci on ci.cart_id = c.id
          where c.user_id = ${userId} and c.status = 'ACTIVE'`;
        fs.writeFileSync(path.join(diagnosticDir, "neon-at-failure.txt"), JSON.stringify(rows, null, 2));
      } catch {}
    }
    try { ev.page = (await page.locator("main").innerText()).slice(-3500); } catch {}
  } finally {
    ev.finishedAt = new Date().toISOString();
    ev.userId = userId;
    ev.orderId = orderId;
    ev.artifactDir = diagnosticDir;
    await Promise.allSettled(networkTasks);
    fs.writeFileSync(path.join(diagnosticDir, "network.jsonl"), network.map((entry) => JSON.stringify(entry)).join("\n"));
    fs.writeFileSync(path.join(diagnosticDir, "console.log"), consoleLines.join("\n"));
    fs.writeFileSync(path.join(diagnosticDir, "summary.json"), JSON.stringify(ev, null, 2));
    fs.writeFileSync(path.join(__dirname, "../reports/local-commerce-low.json"), JSON.stringify(ev, null, 2));
    console.log(JSON.stringify(ev, null, 2));
    await browser.close();
    if (userId && neon) {
      try { await neon`delete from users where id = ${userId}`; }
      catch (error) { console.error("Synthetic user cleanup failed:", error instanceof Error ? error.message : String(error)); }
    }
    if (neon) await neon.end();
  }
})();
