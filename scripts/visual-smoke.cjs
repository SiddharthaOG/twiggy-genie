const { chromium } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

(async () => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("Visual smoke requires DATABASE_URL to target a disposable Preview/test database.");
  const databaseHost = new URL(databaseUrl).hostname;
  if (databaseHost === "c-5.ap-southeast-1.aws.neon.tech") throw new Error("Refusing visual smoke: configured database host is the Twiggy Genie Production Neon endpoint.");
  if (process.env.VISUAL_SMOKE_ALLOW_DB_WRITES !== "1") throw new Error("Visual smoke creates a synthetic account. Set VISUAL_SMOKE_ALLOW_DB_WRITES=1 only after confirming DATABASE_URL targets a disposable Preview/test database.");
  const baseURL = process.env.BASE_URL || "http://127.0.0.1:3000";
  const outDir = path.resolve("reports/visual-smoke-2026-12-27");
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const report = { baseURL, capturedAt: new Date().toISOString(), viewports: [], consoleErrors: [], pageErrors: [], failedRequests: [], httpErrors: [], signupStatus: null, profileStatus: null };
  page.on("console", m => { if (m.type() === "error") report.consoleErrors.push(m.text()); });
  page.on("pageerror", e => report.pageErrors.push(e.message));
  page.on("requestfailed", r => { const error=r.failure()?.errorText ?? "unknown"; if(error!=="net::ERR_ABORTED") report.failedRequests.push({ url: r.url(), error }); });
  page.on("response", r => { if (r.status() >= 400) report.httpErrors.push({ status: r.status(), url: r.url() }); });
  const viewports = [{name:"desktop-1440",width:1440,height:900},{name:"laptop-1280",width:1280,height:800},{name:"mobile-390",width:390,height:844},{name:"mobile-360",width:360,height:800}];
  const email = "visual-" + Date.now() + "@example.test";
  const password = "TwiggyVisual!2026#";
  try {
    for (const vp of viewports) {
      await page.setViewportSize({width:vp.width,height:vp.height});
      await page.goto(baseURL + "/", {waitUntil:"networkidle",timeout:60000});
      await page.screenshot({path:path.join(outDir,"landing-"+vp.name+".png"),fullPage:true,animations:"disabled"});
      const landing = await page.evaluate(() => ({viewport:{width:innerWidth,height:innerHeight},documentWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,horizontalOverflow:document.documentElement.scrollWidth>innerWidth,mainRect:(()=>{const e=document.querySelector("main");if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()}));
      report.viewports.push({route:"/",name:vp.name,...landing});
    }

    await page.setViewportSize({width:1440,height:900});
    await page.goto(baseURL+"/signup",{waitUntil:"networkidle",timeout:60000});
    await page.getByLabel("Name").fill("Twiggy Visual QA");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByLabel("City").selectOption("Hyderabad");
    await page.getByLabel("Diet").selectOption("veg");
    await page.getByLabel(/Allergens/).fill("peanuts");
    await page.getByLabel(/Default budget/).fill("500");
    const signupResp=page.waitForResponse(r=>r.url().includes("/api/auth/signup")&&r.request().method()==="POST");
    await page.getByRole("button",{name:/create account/i}).click();
    report.signupStatus=(await signupResp).status();
    await page.waitForURL("**/onboarding",{timeout:20000});
    await page.getByLabel("Delivery address").fill("Visual QA, Hyderabad");
    await page.getByLabel("City").selectOption("Hyderabad");
    await page.getByLabel("Diet").selectOption("veg");
    await page.getByLabel("Allergens to avoid").fill("peanuts");
    await page.getByLabel(/Default budget/).fill("500");
    const profileResp=page.waitForResponse(r=>r.url().includes("/api/profile")&&r.request().method()==="PATCH");
    await page.getByRole("button",{name:/save food profile/i}).click();
    report.profileStatus=(await profileResp).status();
    await page.waitForURL("**/genie",{timeout:20000});

    for (const vp of viewports) {
      await page.setViewportSize({width:vp.width,height:vp.height});
      await page.goto(baseURL+"/genie",{waitUntil:"networkidle",timeout:60000});
      await page.getByPlaceholder("Tell Genie what you're craving…").waitFor({timeout:15000});
      await page.waitForTimeout(400);
      await page.screenshot({path:path.join(outDir,"genie-"+vp.name+".png"),fullPage:true,animations:"disabled"});
      const genie = await page.evaluate(() => {
        const feed=document.querySelector(".tw-conversation-feed"),composer=document.querySelector(".tw-chat-composer"),textarea=composer?.querySelector("textarea"),send=composer?.querySelector("button[type=submit]");
        const rect=e=>{if(!e)return null;const r=e.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),right:Math.round(r.right),bottom:Math.round(r.bottom),width:Math.round(r.width),height:Math.round(r.height)}};
        return {viewport:{width:innerWidth,height:innerHeight},documentWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,horizontalOverflow:document.documentElement.scrollWidth>innerWidth,feed:rect(feed),composer:rect(composer),composerVisible:!!composer&&rect(composer).bottom<=innerHeight+1,composerControlsVisible:!!textarea&&!!send&&rect(textarea).y>=0&&rect(textarea).bottom<=innerHeight+1&&rect(send).bottom<=innerHeight+1,feedScrollable:!!feed&&feed.scrollHeight>feed.clientHeight&&getComputedStyle(feed).overflowY==="auto",feedScrollTop:feed?.scrollTop??null,welcomeVisible:(()=>{const h=feed?.querySelector(".tw-empty-state h2");if(!h)return false;const r=h.getBoundingClientRect(),f=feed.getBoundingClientRect();return r.top>=f.top&&r.top<f.bottom})()};
      });
      report.viewports.push({route:"/genie",name:vp.name,...genie});
    }
    report.status = report.signupStatus===201&&report.profileStatus===200&&report.viewports.every(v=>!v.horizontalOverflow&&(v.route!=="/genie"||(v.composerVisible&&v.composerControlsVisible&&v.welcomeVisible&&v.feedScrollable)))&&report.consoleErrors.length===0&&report.pageErrors.length===0&&report.failedRequests.length===0&&report.httpErrors.length===0?"PASS":"FAIL";
  } catch (e) {
    report.status="FAIL";
    report.error=e instanceof Error?e.message:String(e);
  } finally {
    report.finishedAt=new Date().toISOString();
    fs.writeFileSync(path.join(outDir,"report.json"),JSON.stringify(report,null,2));
    console.log(JSON.stringify(report,null,2));
    await browser.close();
  }
  if(report.status!=="PASS")process.exitCode=1;
})();