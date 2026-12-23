const { chromium } = require("@playwright/test");
function assertProfile(p,stage){const a=Array.isArray(p.allergens)?p.allergens.map(x=>String(x).toLowerCase()):[];if(p.city!=="Hyderabad"||p.diet!=="veg"||!a.includes("peanuts")||Number(p.defaultBudget)!==500)throw new Error(stage+" profile assertion failed: city/diet/allergens/budget mismatch.");}
const fs=require("node:fs"), path=require("node:path");
(async()=>{
 const base="http://localhost:3000",stamp=Date.now(),email="commerce-low-"+stamp+"@example.test",password="TwiggyE2E!2026#";
 const browser=await chromium.launch({headless:true}),context=await browser.newContext(),page=await context.newPage();
 const ev={scenario:"A_low_value",email,provider:"Groq GPT-OSS 120B",model:"openai/gpt-oss-120b",steps:[],errors:[],cartNetwork:[]};
 const cookieInfo=raw=>({cookieNames:raw.split(";").map(x=>x.trim().split("=")[0]).filter(Boolean),sessionCookiePresent:raw.includes("twiggy_session="),sessionFingerprint:raw?require("node:crypto").createHash("sha256").update(raw).digest("hex").slice(0,12):null});
 page.on("request",async req=>{if((req.url().includes("/api/cart")&&req.method()==="GET")||(req.url().includes("/api/chat")&&req.method()==="POST")){const headers=await req.allHeaders();ev.cartNetwork.push({kind:req.url().includes("/api/chat")?"chat":"cart",...cookieInfo(headers.cookie??"")});}});
 page.on("pageerror",e=>ev.errors.push(e.message));page.on("console",m=>{if(m.type()==="error")ev.errors.push(m.text())});
 async function chat(text){
  const box=page.getByPlaceholder("Tell Genie what you're craving…");await box.fill(text);
  const response=page.waitForResponse(r=>r.url().includes("/api/chat")&&r.request().method()==="POST",{timeout:180000});
  await page.getByRole("button",{name:/send/i}).click();const res=await response;
  ev.steps.push({name:"chat_request",status:res.status(),prompt:text});
  await page.waitForFunction(()=>!document.body.innerText.includes("Genie is thinking…"),null,{timeout:180000});
  await page.waitForTimeout(1200);return await page.locator("main").innerText();
 }
 try{
  await page.goto(base+"/signup");await page.waitForFunction(()=>[...document.querySelectorAll("button")].some(b=>/create account/i.test(b.innerText)&&!b.disabled),null,{timeout:20000});
  await page.getByLabel("Name").fill("Twiggy Commerce Low");await page.getByLabel("Email").fill(email);await page.getByLabel("Password").fill(password);
  await page.getByLabel("City").selectOption("Hyderabad");await page.getByLabel("Diet").selectOption("veg");await page.getByLabel(/Allergens/).fill("peanuts");await page.getByLabel(/Default budget/).fill("500");
  const profileLoadPromise=page.waitForResponse(r=>r.url().includes("/api/profile")&&r.request().method()==="GET",{timeout:30000});const sr=page.waitForResponse(r=>r.url().includes("/api/auth/signup")&&r.request().method()==="POST");await page.getByRole("button",{name:/create account/i}).click();const s=await sr;await page.waitForURL("**/onboarding");ev.steps.push({name:"signup",status:s.status()});
  const profileLoad=await profileLoadPromise;if(!profileLoad.ok())throw new Error("Profile hydration GET status "+profileLoad.status());const loadedProfile=await profileLoad.json();assertProfile(loadedProfile,"hydrated");const uiProfile={city:await page.getByLabel("City").inputValue(),diet:await page.getByLabel("Diet").inputValue(),allergens:await page.getByLabel(/Allergens/).inputValue(),budget:await page.getByLabel(/Default budget/).inputValue()};if(uiProfile.city!=="Hyderabad"||uiProfile.diet!=="veg"||!/peanuts/i.test(uiProfile.allergens)||Number(uiProfile.budget)!==500)throw new Error("Onboarding form did not hydrate saved profile values.");
  const pr=page.waitForResponse(r=>r.url().includes("/api/profile")&&r.request().method()==="PATCH");await page.getByRole("button",{name:/save food profile/i}).click();const p=await pr;if(!p.ok())throw new Error("Profile PATCH status "+p.status());await page.waitForURL("**/genie");const persistedProfile=await page.evaluate(async()=>{const r=await fetch("/api/profile",{cache:"no-store"});return {status:r.status,body:await r.json()};});if(persistedProfile.status!==200)throw new Error("Persisted profile GET status "+persistedProfile.status);assertProfile(persistedProfile.body,"persisted");ev.steps.push({name:"onboarding",status:p.status(),profile:{city:persistedProfile.body.city,diet:persistedProfile.body.diet,allergens:persistedProfile.body.allergens,budget:persistedProfile.body.defaultBudget}});
  const transcript=await chat("Hyderabad mein kuch spicy vegetarian chahiye under 300, peanuts bilkul nahi. Search karo, suitable dish batao aur ek portion cart mein add kar do.");
  ev.steps.push({name:"search_and_add_transcript",text:transcript.slice(-4500)});
  const postChat=await page.evaluate(async()=>{const r=await fetch("/api/cart",{cache:"no-store",credentials:"same-origin"});return {status:r.status,body:await r.json()}});ev.steps.push({name:"cart_get_post_chat",...postChat});
  if(postChat.status!==200||!postChat.body?.cart?.items?.some(i=>i.dish_id==="D1731"))throw new Error("GET /api/cart post-chat did not return D1731: "+JSON.stringify(postChat));
  await page.getByText(postChat.body.cart.items[0].name).waitFor({timeout:30000});
  if(await page.getByRole("button",{name:/preview order/i}).isDisabled())throw new Error("Preview disabled despite authoritative cart response");
  ev.steps.push({name:"cart_panel_post_chat",text:await page.locator("aside").innerText()});
  await page.reload();await page.getByText("Your basket is waiting").waitFor({state:"detached",timeout:15000}).catch(()=>{});
  await page.getByRole("button",{name:/preview order/i}).waitFor({state:"visible",timeout:20000});
  const postReload=await page.evaluate(async()=>{const r=await fetch("/api/cart",{cache:"no-store",credentials:"same-origin"});return {status:r.status,body:await r.json()}});ev.steps.push({name:"cart_get_post_reload",...postReload});
  if(postReload.status!==200||!postReload.body?.cart?.items?.some(i=>i.dish_id==="D1731"))throw new Error("GET /api/cart post-reload failed: "+JSON.stringify(postReload));
  ev.steps.push({name:"cart_updated_after_reload",text:await page.locator("aside").innerText()});
  if(await page.getByRole("button",{name:/preview order/i}).isDisabled())throw new Error("Preview disabled after reload");
  const cf=ev.cartNetwork.find(x=>x.kind==="chat")?.sessionFingerprint, gf=ev.cartNetwork.find(x=>x.kind==="cart")?.sessionFingerprint;ev.steps.push({name:"session_cookie_comparison",sameSession:Boolean(cf&&gf&&cf===gf),chatFingerprint:cf,cartFingerprint:gf});
  await page.getByRole("button",{name:/preview order/i}).click();await page.getByText("Order preview").waitFor({timeout:30000});
  ev.steps.push({name:"preview",text:(await page.locator("main").innerText()).slice(-2000)});
  await page.getByRole("button",{name:/yes, place order/i}).click();await page.getByText(/your order is placed/i).waitFor({timeout:30000});
  const orders=await page.evaluate(async()=>{const r=await fetch("/api/orders");return {status:r.status,body:await r.json()}});
  ev.steps.push({name:"order_list",status:orders.status,orders:orders.body.orders});
  const id=orders.body.orders?.[0]?.id;
  if(id){
   const track=await page.evaluate(async id=>{const r=await fetch("/api/orders/"+id);return {status:r.status,body:await r.json()}},id);ev.steps.push({name:"track",result:track});
   const cancel=await page.evaluate(async id=>{const r=await fetch("/api/orders/"+id,{method:"DELETE"});return {status:r.status,body:await r.json()}},id);ev.steps.push({name:"cancel",result:cancel});
  }
  ev.status="LOW_VALUE_FLOW_COMPLETE";
 }catch(e){ev.status="FAIL";ev.error=e instanceof Error?e.message:String(e);try{ev.page=(await page.locator("main").innerText()).slice(-3000)}catch{}}
 finally{ev.finishedAt=new Date().toISOString();fs.writeFileSync(path.join(__dirname,"../reports/local-commerce-low.json"),JSON.stringify(ev,null,2));console.log(JSON.stringify(ev,null,2));await browser.close()}
})();