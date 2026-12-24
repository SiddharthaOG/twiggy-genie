"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Brand } from "@/components/ui/brand";
import { Button } from "@/components/ui/button";
import { ConstraintChip } from "@/components/ui/constraint-chip";

const steps = [
  ["01", "Discover", "Find meals in your city without turning every preference into a risky filter."],
  ["02", "Choose", "See the dish, its ingredients, spice, price and allergen data before it enters your basket."],
  ["03", "Basket", "Build one clear order. The server checks diet and allergen rules again."],
  ["04", "Preview", "Review the restaurant, exact items, fees, delivery estimate and total."],
  ["05", "Confirm", "Nothing is placed until you approve. High-value orders ask for a second acknowledgement."],
  ["06", "Track", "Follow the order, refresh its status or cancel while the delivery state still allows it."]
];

const stepDetails = [
  "Start with a craving, a city or a mood. Genie makes the search feel human.",
  "Compare dishes with ingredients, allergens, spice and price in view.",
  "Keep one clear basket. Server-side checks travel with every item.",
  "Inspect the exact restaurant, items, fees and delivery estimate.",
  "Approve the order yourself. High-value orders ask you again.",
  "Follow the live order state and cancel while the rules still allow it."
];
const stepSymbols = ["âŒ•", "â‰‹", "â–¤", "âœ“", "âœ³", "â†—"];

const proof = [
  ["Food rules", "Diet and allergen checks run on the server—not only in the assistant's wording."],
  ["Price boundaries", "An explicit order budget is carried into the confirmation snapshot and checked before placement."],
  ["Consent", "Preview is separate from placement. The confirmation is single-use and may require a second acknowledgement."],
  ["Persistence", "Cart, conversation and order history are backed by the database, not only browser state."]
];

function FirstVisitReveal({ reduced }: { reduced: boolean }) {
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (reduced || window.sessionStorage.getItem("twiggy:home-intro-seen") === "1") return;
    let active = true;
    let startFrame = 0;
    let paintFrame = 0;
    let finishTimer: number | undefined;
    let watchdog: number | undefined;
    let minHold: number | undefined;

    startFrame = window.requestAnimationFrame(() => {
      if (!active) return;
      setVisible(true);
      setProgress(12);
    });

    const fontReady = (document.fonts?.ready ?? Promise.resolve()).then(() => {
      if (active) setProgress((value) => Math.max(value, 42));
    });
    const paintReady = new Promise<void>((resolve) => {
      paintFrame = window.requestAnimationFrame(() => {
        paintFrame = window.requestAnimationFrame(() => resolve());
      });
    }).then(() => {
      if (active) setProgress((value) => Math.max(value, 76));
    });
    const pageReady = document.readyState === "complete"
      ? Promise.resolve()
      : new Promise<void>((resolve) => window.addEventListener("load", () => resolve(), { once: true }));

    const minimumHold = new Promise<void>((resolve) => { minHold = window.setTimeout(resolve, 1850); });
    const readiness = Promise.all([fontReady, paintReady, pageReady, minimumHold]);
    const hardStop = new Promise<void>((resolve) => { watchdog = window.setTimeout(resolve, 2100); });

    void Promise.race([readiness, hardStop]).then(() => {
      if (!active) return;
      setProgress(100);
      finishTimer = window.setTimeout(() => {
        if (!active) return;
        window.sessionStorage.setItem("twiggy:home-intro-seen", "1");
        setVisible(false);
      }, 90);
    });

    return () => {
      active = false;
      window.cancelAnimationFrame(startFrame);
      window.cancelAnimationFrame(paintFrame);
      if (finishTimer !== undefined) window.clearTimeout(finishTimer);
      if (watchdog !== undefined) window.clearTimeout(watchdog);
      if (minHold !== undefined) window.clearTimeout(minHold);
    };
  }, [reduced]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          data-testid="home-preloader"
          className="tw-preloader fixed inset-0 z-[100] grid place-items-center text-[var(--tw-espresso)]"
          initial={{ opacity: 0, clipPath: "inset(0 0 0 0)" }}
          animate={{ opacity: 1, clipPath: "inset(0 0 0 0)" }}
          exit={{ clipPath: "inset(0 0 100% 0)", opacity: 1 }}
          transition={{ opacity: { duration: .16 }, clipPath: { duration: reduced ? .18 : .62, ease: [0.76, 0, 0.24, 1] } }}
          aria-label="Preparing your Genie"
          role="status"
        >
          <div className="tw-preloader-grain" aria-hidden="true" />
          <div className="relative z-10 flex flex-col items-center text-center">
            <motion.div className="tw-loader-brand"
              initial={{ opacity: 0, y: 12, scale: .86 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: .38, ease: [0.22, 1, 0.36, 1] }}>
              <Brand />
            </motion.div>
            <div className="tw-loader-orbit mt-7" aria-hidden="true">
              <svg viewBox="0 0 240 240" role="presentation">
                <motion.circle cx="120" cy="120" r="104" fill="none"
                  stroke="var(--tw-action)" strokeWidth="1.1" strokeDasharray="3 7" pathLength={1}
                  initial={{ pathLength: 0, opacity: .2 }}
                  animate={{ pathLength: 1, opacity: .72 }}
                  transition={{ duration: .52, delay: .18, ease: "easeInOut" }} />
                <circle cx="120" cy="120" r="88" fill="none" stroke="var(--tw-line)" strokeWidth="1" />
                <circle cx="120" cy="120" r="4" fill="var(--tw-saffron)" />
              </svg>
              <span className="tw-loader-seal display-font">t</span>
            </div>
            <p className="display-font mt-5 text-3xl sm:text-4xl">A better table begins with care.</p>
            <p className="mt-2 text-[10px] font-bold uppercase tracking-[.24em] text-[var(--tw-muted)]">Preparing the details that matter</p>
            <div className="tw-loader-progress mt-7">
              <motion.span className="block h-full origin-left rounded-full bg-[var(--tw-action)]"
                animate={{ scaleX: progress / 100 }} transition={{ duration: .34, ease: [0.22, 1, 0.36, 1] }} />
            </div>
            <p className="mt-2 text-[10px] tabular-nums text-[var(--tw-muted)]">{progress}% ready</p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
function Reveal({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: .18 }}
      transition={{ duration: reduced ? 0 : .7, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

export default function HomePage() {
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    const chapters = Array.from(document.querySelectorAll<HTMLElement>("[data-process-step]"));
    if (!chapters.length) return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!visible) return;
      const index = Number((visible.target as HTMLElement).dataset.processStep);
      if (Number.isFinite(index)) setActiveStep(index);
    }, { rootMargin: "-38% 0px -48% 0px", threshold: [0, .12, .25, .4] });
    chapters.forEach((chapter) => observer.observe(chapter));
    return () => observer.disconnect();
  }, []);
  const reduceMotion = useReducedMotion();
  return (
    <main className="relative min-h-screen overflow-x-clip bg-[var(--tw-cream)]">
      <FirstVisitReveal reduced={Boolean(reduceMotion)} />
      <header className="relative z-20 flex items-center justify-between px-5 py-5 sm:px-10 lg:px-16">
        <Brand />
        <nav className="hidden items-center gap-8 text-sm text-[var(--tw-muted)] sm:flex">
          <a href="#process" className="hover:text-[var(--tw-espresso)]">The process</a>
          <a href="#quality" className="hover:text-[var(--tw-espresso)]">Our standards</a>
          <Link href="/mcp-info" className="hover:text-[var(--tw-espresso)]">Connect MCP</Link>
          <Link href="/login" className="hover:text-[var(--tw-espresso)]">Log in</Link>
        </nav>
        <Link href="/signup"><Button tone="dark" className="px-4 py-2.5">Get started <span aria-hidden>↗</span></Button></Link>
      </header>

      <section className="relative mx-auto grid min-h-[760px] max-w-[1440px] items-center gap-12 px-5 pb-24 pt-12 sm:px-10 lg:grid-cols-[1.05fr_.95fr] lg:px-16 lg:pt-0">
        <motion.div initial={reduceMotion ? false : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .8, ease: "easeOut" }} className="relative z-10">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-[var(--tw-line)] bg-white/70 px-4 py-2 text-[10px] font-bold tracking-[.18em] text-[var(--tw-muted)]">
            <span className="h-2 w-2 rounded-full bg-[var(--tw-basil)]" /> A FOOD CONCIERGE WITH PRINCIPLES
          </div>
          <h1 className="display-font max-w-[800px] text-[clamp(3.5rem,7.4vw,7.2rem)] leading-[.91] tracking-[-.065em]">
            Order food from <span className="text-[var(--tw-action)]">any AI</span> assistant.
          </h1>
          <p className="mt-7 max-w-xl text-base leading-8 text-[var(--tw-muted)] sm:text-lg">
            A craving is personal. Your diet, allergies, budget and final say should be treated that way too. Genie brings the care of a thoughtful kitchen to AI-powered ordering.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup"><Button tone="saffron" className="px-7 py-4">Meet your Genie <span aria-hidden>→</span></Button></Link>
            <Link href="/mcp-info"><Button tone="outline" className="px-7 py-4">Connect an MCP assistant</Button></Link>
          </div>
          <div className="mt-8 flex flex-wrap gap-2">
            <ConstraintChip tone="green">Diet-aware</ConstraintChip>
            <ConstraintChip tone="amber">Allergen checks</ConstraintChip>
            <ConstraintChip>Preview before consent</ConstraintChip>
          </div>
        </motion.div>

        <motion.div initial={reduceMotion ? false : { opacity: 0, y: 32, rotate: 1.5 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ duration: .95, delay: .12, ease: [0.22, 1, 0.36, 1] }} className="relative mx-auto w-full max-w-[590px]">
          <div className="absolute -right-10 -top-12 h-64 w-64 rounded-full bg-[var(--tw-saffron)]/30 blur-3xl" />
          <div className="absolute -bottom-10 -left-12 h-64 w-64 rounded-full bg-[var(--tw-basil)]/14 blur-3xl" />
          <div className="tw-ambient-plate absolute -right-4 top-8 h-64 w-64 opacity-50" />
          <div className="relative overflow-hidden rounded-[34px] border border-[var(--tw-line)] bg-[var(--tw-paper)] p-5 shadow-[0_34px_100px_rgba(75,47,22,.14)] sm:p-7">
            <div className="flex items-center justify-between border-b border-[var(--tw-line)] pb-4">
              <div className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--tw-espresso)] text-xl text-[var(--tw-saffron)]">✳</span><div><p className="text-xs font-extrabold">Genie</p><p className="text-[10px] text-[var(--tw-muted)]">Your personal food concierge</p></div></div>
              <span className="rounded-full bg-[var(--tw-basil)]/10 px-3 py-1 text-[10px] font-bold text-[var(--tw-basil)]">● Rules active</span>
            </div>
            <div className="py-6">
              <div className="ml-auto max-w-[88%] rounded-[20px] rounded-br-md border border-[var(--tw-line)] bg-[var(--tw-cream-2)] px-4 py-3 text-sm leading-6">Spicy vegetarian food under ₹300. No peanuts.</div>
              <div className="mt-4 max-w-[94%] rounded-[20px] rounded-bl-md border border-[var(--tw-line)] bg-white px-4 py-3 text-sm leading-6 text-[var(--tw-cocoa)]">I’ll look for a compatible dish, check the ingredients and price, then let you review the basket.</div>
              <div className="mt-5 rounded-2xl border border-[var(--tw-line)] bg-white/80 p-4">
                <p className="eyebrow text-[var(--tw-muted)]">The checks that matter</p>
                <div className="mt-3 flex flex-wrap gap-2"><ConstraintChip tone="green">Vegetarian</ConstraintChip><ConstraintChip tone="amber">No peanuts</ConstraintChip><ConstraintChip>Under ₹300</ConstraintChip></div>
                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--tw-line)] pt-4 text-center">
                  <div><p className="display-font text-2xl">01</p><p className="mt-1 text-[9px] text-[var(--tw-muted)]">Dish checks</p></div>
                  <div><p className="display-font text-2xl">02</p><p className="mt-1 text-[9px] text-[var(--tw-muted)]">Order review</p></div>
                  <div><p className="display-font text-2xl">03</p><p className="mt-1 text-[9px] text-[var(--tw-muted)]">Your yes</p></div>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between rounded-xl bg-[var(--tw-espresso)] px-4 py-3 text-xs text-white"><span>Nothing is placed without approval.</span><span className="text-[var(--tw-saffron)]">Always →</span></div>
            </div>
          </div>
          <div className="absolute -bottom-7 -right-2 rounded-2xl border border-[var(--tw-line)] bg-white px-4 py-3 shadow-lg sm:-right-8"><p className="eyebrow text-[var(--tw-muted)]">Our promise</p><p className="display-font mt-1 text-xl">Your rules are the recipe.</p></div>
        </motion.div>
      </section>

      <section className="border-y border-[var(--tw-line)] bg-[var(--tw-paper)] px-5 py-20 sm:px-10 lg:px-16">
        <div className="mx-auto grid max-w-[1280px] gap-10 lg:grid-cols-[.75fr_1.25fr]">
          <Reveal><p className="eyebrow text-[var(--tw-action)]">The problem</p><h2 className="display-font mt-5 text-5xl leading-[.98] sm:text-6xl">A meal should never make you negotiate your food rules.</h2></Reveal>
          <Reveal delay={.12}><div className="grid gap-5 sm:grid-cols-3">
            {[["01","A missed detail","An allergen hidden in a dish description can matter more than a perfect recommendation."],["02","A silent swap","A different dish is not a harmless substitute when someone chose carefully."],["03","A rushed checkout","Ordering should never happen before the person has reviewed the exact basket."]].map(([n,title,body])=>(
              <article key={n} className="border-t border-[var(--tw-line)] pt-4"><p className="text-[10px] font-black tracking-[.18em] text-[var(--tw-action)]">{n}</p><h3 className="display-font mt-4 text-2xl">{title}</h3><p className="mt-3 text-sm leading-7 text-[var(--tw-muted)]">{body}</p></article>
            ))}
          </div></Reveal>
        </div>
      </section>

      <section id="process" className="relative overflow-x-clip px-5 py-24 sm:px-10 lg:px-16">
        <div className="pointer-events-none absolute -right-52 top-24 h-[34rem] w-[34rem] rounded-full border border-[var(--tw-line)] opacity-60" />
        <div className="pointer-events-none absolute -right-40 top-36 h-[28rem] w-[28rem] rounded-full border border-[var(--tw-line)] opacity-45" />
        <div className="relative mx-auto max-w-[1280px]">
          <Reveal><p className="eyebrow text-[var(--tw-action)]">From craving to doorstep</p><h2 className="display-font mt-5 max-w-3xl text-5xl leading-[.98] sm:text-7xl">A careful process. One clear decision at a time.</h2><p className="mt-6 max-w-xl text-sm leading-7 text-[var(--tw-muted)]">Like a good kitchen, each stage has a purpose. The steps stay visible, and the final decision always belongs to you.</p></Reveal>

          <div className="tw-process-layout mt-14">
            <div className="tw-process-stage-column">
              <div className="tw-process-stage" data-testid="process-stage">
                <div className="tw-process-stage-top">
                  <p className="eyebrow text-[var(--tw-action)]">The table, in six deliberate steps</p>
                  <span className="tw-stage-seal" aria-hidden="true">âœ³</span>
                </div>
                <div className="tw-process-art" data-step={activeStep} aria-hidden="true">
                  <span className="tw-art-orbit tw-art-orbit--one" /><span className="tw-art-orbit tw-art-orbit--two" /><span className="tw-art-orbit tw-art-orbit--three" />
                  <span className="tw-art-satellite tw-art-satellite--one" /><span className="tw-art-satellite tw-art-satellite--two" />
                  <div className="tw-art-plate"><span className="tw-art-plate-rim" /><span className="tw-art-plate-inner" /><span className="tw-art-icon">{stepSymbols[activeStep]}</span></div>
                  <span className="tw-art-tag tw-art-tag--one">TASTE</span><span className="tw-art-tag tw-art-tag--two">YOUR RULES</span>
                  <span className="tw-art-note">âœ³ made with care</span>
                </div>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div key={activeStep} className="tw-process-stage-copy"
                    initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
                    transition={{ duration: reduceMotion ? 0 : .28, ease: [0.22, 1, 0.36, 1] }}>
                    <div className="flex items-center justify-between">
                      <p className="eyebrow text-[var(--tw-action)]">Chapter {steps[activeStep][0]}</p>
                      <span className="display-font text-2xl tabular-nums">{steps[activeStep][0]} <span className="text-base text-[var(--tw-muted)]">/ 06</span></span>
                    </div>
                    <h3 className="display-font mt-2 text-5xl leading-none">{steps[activeStep][1]}</h3>
                    <p className="mt-3 max-w-md text-sm leading-6 text-[var(--tw-cocoa)]">{stepDetails[activeStep]}</p>
                  </motion.div>
                </AnimatePresence>
                <div className="tw-process-progress" role="group" aria-label="Six-step journey progress">
                  {steps.map((step, index) => <span key={step[0]} data-progress-step={index} data-active={index === activeStep} className="tw-process-progress-segment" aria-label={step[1]} />)}
                </div>
                <p className="tw-stage-footer"><span>DISCOVER WITH INTENTION</span><span>ORDER WITH CONFIDENCE</span></p>
              </div>
            </div>
            <div className="tw-process-chapters-column">
              <div className="tw-process-mobile-progress" aria-live="polite">
                <div className="tw-process-mobile-meta"><span>{steps[activeStep][0]} / 06</span><strong>{steps[activeStep][1]}</strong></div>
                <div className="tw-process-progress">
                  {steps.map((step, index) => <span key={step[0]} data-progress-step={index} data-active={index === activeStep} className="tw-process-progress-segment" />)}
                </div>
              </div>
              <div className="tw-process-chapters">
                {steps.map(([n, title, body], index) => (
                  <article key={n} data-process-step={index} data-active={activeStep === index} className="tw-process-step" aria-label={'Chapter ' + n + ': ' + title}>
                    <div className="flex items-center justify-between gap-4">
                      <p className="eyebrow text-[var(--tw-action)]">Chapter {n}</p>
                      <span className="text-xs font-semibold tabular-nums">{n} / 06</span>
                    </div>
                    <h3 className="display-font mt-5">{title}</h3>
                    <p className="mt-4 max-w-xl text-sm leading-7">{body}</p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
      <section id="quality" className="bg-[var(--tw-espresso)] px-5 py-24 text-[var(--tw-paper)] sm:px-10 lg:px-16">
        <div className="mx-auto grid max-w-[1280px] gap-12 lg:grid-cols-[.85fr_1.15fr]">
          <Reveal><p className="eyebrow text-[var(--tw-saffron)]">What we take seriously</p><h2 className="display-font mt-5 text-5xl leading-[.98] sm:text-7xl">Your rules are not just words in a prompt.</h2><p className="mt-6 max-w-md text-sm leading-7 text-white/60">The assistant helps you explore. The server is responsible for enforcing the boundaries before a dish enters the cart or an order is placed.</p></Reveal>
          <div className="grid gap-0">
            {proof.map(([title,body],index)=>(
              <Reveal key={title} delay={index*.06}><article className="grid gap-3 border-t border-white/15 py-6 sm:grid-cols-[110px_1fr]"><span className="text-[10px] font-black tracking-[.2em] text-[var(--tw-saffron)]">0{index+1}</span><div><h3 className="display-font text-3xl">{title}</h3><p className="mt-2 max-w-xl text-sm leading-7 text-white/60">{body}</p></div></article></Reveal>
            ))}
          </div>
        </div>
        <div className="mx-auto mt-16 grid max-w-[1280px] gap-8 border-t border-white/15 pt-8 sm:grid-cols-3">
          <div><p className="display-font text-4xl">8</p><p className="mt-2 text-xs text-white/60">Typed MCP tools for discovery, menu, cart, preview and order lifecycle.</p></div>
          <div><p className="display-font text-4xl">Neon</p><p className="mt-2 text-xs text-white/60">Persistent profiles, carts, conversations, confirmations and orders.</p></div>
          <div><p className="display-font text-4xl">11 / 25</p><p className="mt-2 text-xs text-white/60">Latest measured evaluation snapshot. We publish the current result, not a made-up success rate.</p></div>
        </div>
      </section>

      <section className="px-5 py-24 sm:px-10 lg:px-16">
        <div className="mx-auto grid max-w-[1280px] items-center gap-10 rounded-[32px] border border-[var(--tw-line)] bg-[var(--tw-paper)] p-7 shadow-[0_22px_70px_rgba(31,23,18,.06)] sm:p-12 lg:grid-cols-[1fr_auto]">
          <Reveal><p className="eyebrow text-[var(--tw-action)]">One concierge. Wherever you work.</p><h2 className="display-font mt-4 text-5xl leading-none sm:text-6xl">Bring Genie to your AI assistant.</h2><p className="mt-5 max-w-xl text-sm leading-7 text-[var(--tw-muted)]">Connect Claude, Cursor or MCP Inspector. Use the same policy-aware tools and let Genie handle the careful parts of ordering.</p><p className="mt-4 text-xs text-[var(--tw-muted)]">MCP endpoint: <code className="rounded bg-[var(--tw-cream-2)] px-2 py-1">/mcp</code></p></Reveal>
          <Reveal delay={.12}><div className="flex flex-col gap-3 sm:min-w-[220px]"><Link href="/mcp-info"><Button tone="dark" className="w-full px-7 py-4">Connect MCP →</Button></Link><Link href="/signup"><Button tone="outline" className="w-full px-7 py-4">Meet Genie</Button></Link></div></Reveal>
        </div>
      </section>

      <footer className="flex flex-col justify-between gap-4 border-t border-[var(--tw-line)] px-5 py-8 text-xs text-[var(--tw-muted)] sm:flex-row sm:px-10 lg:px-16"><Brand /><span>Claude · Cursor · MCP Inspector</span><span>© 2026 Twiggy Genie</span></footer>
    </main>
  );
}
