"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { Brand } from "@/components/ui/brand";
import { Button } from "@/components/ui/button";
import { ConstraintChip } from "@/components/ui/constraint-chip";
import { FloatingNav } from "@/components/ui/app-nav";

const MARKETING_LINKS = [
  { href: "#process", label: "The process", key: "process" },
  { href: "#quality", label: "Our standards", key: "quality" },
  { href: "/mcp-info", label: "Connect MCP", key: "mcp-info" },
  { href: "/login", label: "Log in", key: "login" }
];

const steps = [
  ["01", "Discover", "Find meals in your city without turning every preference into a risky filter."],
  ["02", "Choose", "See the dish, its ingredients, spice, price and allergen data before it enters your basket."],
  ["03", "Basket", "Build one clear order. The server checks diet and allergen rules again."],
  ["04", "Preview", "Review the restaurant, exact items, fees, delivery estimate and total."],
  ["05", "Confirm", "Nothing is placed until you approve. High-value orders ask for a second acknowledgement."],
  ["06", "Track", "Follow the order, refresh its status or cancel while the delivery state still allows it."]
] as const;

const proof = [
  ["Food rules", "Diet and allergen checks run on the server — not only in the assistant’s wording."],
  ["Price boundaries", "An explicit order budget is carried into the confirmation snapshot and checked before placement."],
  ["Consent", "Preview is separate from placement. The confirmation is single-use and may require a second acknowledgement."],
  ["Persistence", "Cart, conversation and order history are backed by the database, not only browser state."]
] as const;

function ProcessFrame({ stepIndex }: { stepIndex: number }) {
  if (stepIndex === 0) {
    return (
      <div className="space-y-3 rounded-2xl border border-white/10 bg-[var(--tw-dark-card)] p-4 text-xs text-white/90">
        <div className="flex items-center justify-between text-[10px] text-white/50">
          <span className="font-semibold uppercase tracking-widest">Ask Genie</span>
          <span className="rounded-full bg-[var(--tw-basil)]/20 px-2 py-0.5 text-[var(--tw-basil-soft)]">● Rules active</span>
        </div>
        <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-white/10 px-3.5 py-2.5 text-white">
          Spicy vegetarian dinner under ₹300. No peanuts.
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--tw-saffron)]">Deccan Hearth · Hyderabad</span>
            <span className="tabular-nums text-white/60">22 min</span>
          </div>
          <p className="mt-1 text-[11px] text-white/65">3 matching dishes checked against your profile rules.</p>
        </div>
      </div>
    );
  }
  if (stepIndex === 1) {
    return (
      <div className="space-y-3 rounded-2xl border border-white/10 bg-[var(--tw-dark-card)] p-4 text-xs text-white/90">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[10px] uppercase tracking-widest text-[var(--tw-saffron)]">Verified dish</p>
            <p className="display-font mt-1 text-2xl text-white">Smoked Paneer Tikka</p>
          </div>
          <strong className="tabular-nums text-lg text-white">₹265</strong>
        </div>
        <p className="text-[11px] leading-5 text-white/65">Charred cottage cheese, saffron glaze, pickled shallots, mint chutney. No peanuts or tree nuts detected.</p>
        <div className="flex flex-wrap gap-1.5">
          <span className="rounded-full bg-[var(--tw-basil)]/25 px-2.5 py-1 text-[10px] font-semibold text-[var(--tw-basil-soft)]">✓ Vegetarian</span>
          <span className="rounded-full bg-[var(--tw-saffron)]/20 px-2.5 py-1 text-[10px] font-semibold text-[var(--tw-saffron)]">Medium-spicy</span>
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] text-white/75">Under ₹300</span>
        </div>
      </div>
    );
  }
  if (stepIndex === 2) {
    return (
      <div className="space-y-3 rounded-2xl border border-white/10 bg-[var(--tw-dark-card)] p-4 text-xs text-white/90">
        <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
          <span className="font-semibold text-white">The basket</span>
          <span className="rounded-full bg-[var(--tw-saffron)]/20 px-2.5 py-0.5 text-[10px] font-bold text-[var(--tw-saffron)]">2 items</span>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-white/[0.05] px-3 py-2.5">
          <span>1 × Smoked Paneer Tikka</span>
          <strong className="tabular-nums">₹265</strong>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-white/[0.05] px-3 py-2.5">
          <span>1 × Garlic Naan</span>
          <strong className="tabular-nums">₹65</strong>
        </div>
        <div className="flex items-center justify-between pt-1 text-[11px] text-[var(--tw-basil-soft)]">
          <span>✓ Server re-checked allergens</span>
          <span className="tabular-nums font-bold text-white">₹330</span>
        </div>
      </div>
    );
  }
  if (stepIndex === 3) {
    return (
      <div className="space-y-3 rounded-2xl border border-[var(--tw-saffron)]/35 bg-[var(--tw-dark-card)] p-4 text-xs text-white/90">
        <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--tw-saffron)]">Order preview</p>
        <div className="space-y-1.5 text-[11px] text-white/75">
          <div className="flex justify-between"><span>Restaurant</span><strong className="text-white">Deccan Hearth</strong></div>
          <div className="flex justify-between"><span>Items subtotal</span><span className="tabular-nums">₹330</span></div>
          <div className="flex justify-between"><span>Delivery fee</span><span className="tabular-nums">₹35</span></div>
          <div className="flex justify-between"><span>Estimated arrival</span><span>26 min</span></div>
        </div>
        <div className="flex items-center justify-between border-t border-white/10 pt-2.5">
          <span className="text-white/60">Final total</span>
          <strong className="display-font text-2xl text-white">₹365</strong>
        </div>
      </div>
    );
  }
  if (stepIndex === 4) {
    return (
      <div className="space-y-3 rounded-2xl border border-[var(--tw-action)]/45 bg-[var(--tw-dark-card)] p-4 text-xs text-white/90">
        <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--tw-accent)]">Explicit consent</p>
        <p className="text-sm font-medium text-white">Nothing is placed until you say yes.</p>
        <p className="text-[11px] leading-5 text-white/65">Confirmation tokens are single-use and resolved server-side. High-value baskets require a second acknowledgement.</p>
        <div className="flex gap-2 pt-1">
          <span className="flex-1 rounded-full bg-[var(--tw-action)] py-2 text-center text-[11px] font-bold text-white">Yes, place order →</span>
          <span className="rounded-full border border-white/20 px-4 py-2 text-[11px] text-white/75">Dismiss</span>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-3 rounded-2xl border border-[var(--tw-basil)]/35 bg-[var(--tw-dark-card)] p-4 text-xs text-white/90">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--tw-basil-soft)]">Live tracking</span>
        <span className="rounded-full bg-[var(--tw-saffron)]/20 px-2.5 py-0.5 text-[10px] font-bold text-[var(--tw-saffron)]">PREPARING</span>
      </div>
      <div className="grid grid-cols-4 gap-1.5 pt-1 text-[9px] font-bold uppercase tracking-wider">
        <span className="rounded-full bg-[var(--tw-basil)] px-2 py-1 text-center text-white">Placed</span>
        <span className="rounded-full bg-[var(--tw-basil)] px-2 py-1 text-center text-white">Accepted</span>
        <span className="rounded-full bg-[var(--tw-saffron)] px-2 py-1 text-center text-[var(--tw-espresso)]">Kitchen</span>
        <span className="rounded-full bg-white/10 px-2 py-1 text-center text-white/50">Door</span>
      </div>
      <p className="text-[11px] text-white/65">Estimated arrival in 22 minutes. Two-step cancellation available while the kitchen state allows it.</p>
    </div>
  );
}

function Reveal({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.18 }}
      transition={{ duration: reduced ? 0 : 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

// Set true once authentic photography is added at:
//   public/editorial/hero-paneer.webp
//   public/editorial/table-biryani.webp
const HAS_EDITORIAL_HERO_ASSET = false;
const HAS_EDITORIAL_BANNER_ASSET = false;

export default function HomePage() {
  const [activeStep, setActiveStep] = useState(0);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const reduceMotion = useReducedMotion();
  const qualityRef = useRef<HTMLElement | null>(null);
  const { scrollYProgress } = useScroll();
  const progressScaleX = useSpring(scrollYProgress, { stiffness: 280, damping: 32, restDelta: 0.001 });
  const { scrollYProgress: qualityProgress } = useScroll({
    target: qualityRef,
    offset: ["start end", "start 0.25"]
  });
  const qualityWipeInset = useTransform(qualityProgress, [0, 1], ["4.5%", "0%"]);

  useEffect(() => {
    const chapters = Array.from(document.querySelectorAll<HTMLElement>("[data-process-step]"));
    if (!chapters.length) return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!visible) return;
      const index = Number((visible.target as HTMLElement).dataset.processStep);
      if (Number.isFinite(index)) setActiveStep(index);
    }, { rootMargin: "-35% 0px -45% 0px", threshold: [0, 0.12, 0.25, 0.45] });
    chapters.forEach((chapter) => observer.observe(chapter));
    return () => observer.disconnect();
  }, []);

  return (
    <main className="relative min-h-screen overflow-x-clip">
      {!reduceMotion && (
        <motion.div
          aria-hidden="true"
          style={{ scaleX: progressScaleX }}
          className="fixed inset-x-0 top-0 z-50 h-[2px] origin-left bg-[var(--tw-action)]"
        />
      )}
      <FloatingNav
        links={MARKETING_LINKS}
        cta={{ href: "/signup", label: "Get started", tone: "dark" }}
      />

      <section className="relative mx-auto grid max-w-[1440px] items-center gap-10 px-5 pb-20 pt-10 sm:px-10 lg:grid-cols-[1.02fr_.98fr] lg:px-16 lg:pb-28 lg:pt-14">
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.52, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10"
        >
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--tw-line)] bg-[var(--tw-paper)]/80 px-4 py-2 text-[10px] font-bold tracking-[.18em] text-[var(--tw-muted)]">
            <span className="h-2 w-2 rounded-full bg-[var(--tw-basil)]" aria-hidden="true" /> A FOOD CONCIERGE WITH PRINCIPLES
          </div>
          <h1 className="display-font max-w-[780px] text-[clamp(3.2rem,7vw,6.6rem)] leading-[.92] tracking-[-.06em] text-[var(--tw-espresso)]">
            Order food from <em className="font-normal text-[var(--tw-action)]">any AI</em> assistant.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-8 text-[var(--tw-cocoa)] sm:text-lg">
            Your diet, allergies, budget, and final say stay enforced on the server. Genie brings the care of a thoughtful kitchen to AI-powered ordering.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup"><Button tone="saffron" className="px-7 py-4">Meet your Genie <span aria-hidden="true">→</span></Button></Link>
            <Link href="/mcp-info"><Button tone="outline" className="px-7 py-4">Connect an MCP assistant</Button></Link>
          </div>
          <div className="mt-7 flex flex-wrap gap-2">
            <ConstraintChip tone="green">Diet-aware</ConstraintChip>
            <ConstraintChip tone="amber">Allergen checks</ConstraintChip>
            <ConstraintChip>Preview before consent</ConstraintChip>
          </div>
          <nav aria-label="Order journey chapters" className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--tw-line)] pt-5 text-[11px] font-semibold text-[var(--tw-muted)]">
            {steps.map(([num, label], idx) => (
              <a
                key={num}
                href="#process"
                onClick={() => setActiveStep(idx)}
                className="inline-flex items-center gap-1.5 transition-colors hover:text-[var(--tw-espresso)]"
              >
                <span className="tabular-nums text-[var(--tw-action)]">{num}</span>
                <span>{label}</span>
              </a>
            ))}
          </nav>
        </motion.div>

        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 22, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: reduceMotion ? 0 : 0.58, delay: reduceMotion ? 0 : 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="relative mx-auto w-full max-w-[600px]"
        >
          <div className="relative overflow-hidden rounded-[32px] border border-[var(--tw-line)] bg-[var(--tw-dark)] shadow-[0_32px_90px_rgba(26,20,16,.24)]">
            <div className="tw-hero-photo-fallback relative aspect-[4/3] w-full overflow-hidden">
              {HAS_EDITORIAL_HERO_ASSET && !heroImgFailed ? (
                <Image
                  src="/editorial/hero-paneer.webp"
                  alt="Charred paneer tikka and warm garlic naan served on matte stoneware plates in golden evening light"
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 560px"
                  className="object-cover"
                  onError={() => setHeroImgFailed(true)}
                />
              ) : (
                <div className="absolute inset-0 flex flex-col justify-between p-5 sm:p-6">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[.16em] text-white/60">
                    <span>Hyderabad · Curated Table</span>
                    <span className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 text-[var(--tw-saffron)]">Live menu</span>
                  </div>
                  <div className="my-auto grid gap-3 pb-16">
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/12 bg-[var(--tw-dark-card)]/90 px-4 py-3 text-white">
                      <div>
                        <p className="text-[10px] uppercase tracking-[.14em] text-[var(--tw-saffron)]">Top match</p>
                        <p className="display-font mt-0.5 text-xl sm:text-2xl">Smoked Paneer Tikka</p>
                        <p className="mt-0.5 text-[11px] text-white/60">Deccan Hearth · Veg · No peanuts</p>
                      </div>
                      <div className="text-right">
                        <strong className="tabular-nums text-base text-white">₹265</strong>
                        <p className="text-[10px] text-[var(--tw-basil-soft)]">Verified</p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-2.5 text-white/85">
                      <span className="text-xs">Garlic Naan · Fresh tandoor</span>
                      <strong className="tabular-nums text-xs text-white">₹65</strong>
                    </div>
                  </div>
                </div>
              )}
              <div className="tw-hero-photo-overlay pointer-events-none absolute inset-0" />
            </div>

            <div className="relative z-10 -mt-20 p-5 sm:p-6">
              <div className="tw-hero-preview-card rounded-2xl border border-white/15 p-4 text-white backdrop-blur-md">
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-bold uppercase tracking-[.16em] text-[var(--tw-saffron)]">✳ Genie preview</span>
                  <span className="rounded-full bg-[var(--tw-basil)]/25 px-2.5 py-0.5 font-semibold text-[var(--tw-basil-soft)]">● Rules active</span>
                </div>
                <p className="mt-2.5 text-sm font-medium">“Spicy vegetarian dinner under ₹300. No peanuts.”</p>
                <div className="mt-3 flex items-center justify-between border-t border-white/12 pt-3 text-xs text-white/75">
                  <span>Nothing is placed without your yes.</span>
                  <strong className="text-[var(--tw-saffron)]">Always →</strong>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      <section className="border-y border-[var(--tw-line)] bg-[var(--tw-paper)] px-5 py-20 sm:px-10 lg:px-16">
        <div className="mx-auto grid max-w-[1280px] gap-10 lg:grid-cols-[.75fr_1.25fr]">
          <Reveal>
            <p className="eyebrow text-[var(--tw-action)]">The problem</p>
            <h2 className="display-font mt-5 text-4xl leading-[.98] sm:text-6xl">
              A meal should never make you negotiate <em className="text-[var(--tw-muted)]">your food rules.</em>
            </h2>
          </Reveal>
          <Reveal delay={0.08}>
            <div className="grid gap-6 sm:grid-cols-3">
              {[
                ["01", "A missed detail", "An allergen hidden in a dish description can matter more than a perfect recommendation."],
                ["02", "A silent swap", "A different dish is not a harmless substitute when someone chose carefully."],
                ["03", "A rushed checkout", "Ordering should never happen before the person has reviewed the exact basket."]
              ].map(([n, title, body]) => (
                <article key={n} className="border-t border-[var(--tw-line)] pt-4">
                  <p className="text-[10px] font-black tracking-[.18em] text-[var(--tw-action)]">{n}</p>
                  <h3 className="display-font mt-3 text-2xl">{title}</h3>
                  <p className="mt-2.5 text-sm leading-7 text-[var(--tw-muted)]">{body}</p>
                </article>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      <section id="process" className="relative overflow-x-clip px-5 py-24 sm:px-10 lg:px-16">
        <div className="relative mx-auto max-w-[1280px]">
          <Reveal>
            <p className="eyebrow text-[var(--tw-action)]">— From craving to doorstep</p>
            <h2 className="display-font mt-4 max-w-3xl text-4xl leading-[.98] sm:text-6xl">
              A careful process. <em className="text-[var(--tw-muted)]">One clear decision at a time.</em>
            </h2>
            <p className="mt-5 max-w-xl text-sm leading-7 text-[var(--tw-muted)]">
              Every stage stays visible inside the product, and the final decision always belongs to you.
            </p>
          </Reveal>

          <div className="tw-process-layout mt-14">
            <div className="tw-process-stage-column">
              <div className="tw-process-stage" data-testid="process-stage">
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-bold uppercase tracking-[.16em] text-[var(--tw-saffron)]">Chapter {steps[activeStep][0]}</span>
                  <span className="tabular-nums text-white/55">{steps[activeStep][0]} / 06</span>
                </div>

                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={activeStep}
                    initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduceMotion ? undefined : { opacity: 0, y: -10 }}
                    transition={{ duration: reduceMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-4"
                  >
                    <ProcessFrame stepIndex={activeStep} />
                    <div>
                      <h3 className="display-font text-4xl text-white">{steps[activeStep][1]}</h3>
                      <p className="mt-2 max-w-md text-sm leading-6 text-white/68">{steps[activeStep][2]}</p>
                    </div>
                  </motion.div>
                </AnimatePresence>

                <div className="tw-process-progress" role="group" aria-label="Six-step journey progress">
                  {steps.map((step, index) => (
                    <button
                      type="button"
                      key={step[0]}
                      onClick={() => setActiveStep(index)}
                      data-progress-step={index}
                      data-active={index === activeStep}
                      className="tw-process-progress-segment cursor-pointer border-0"
                      aria-label={`View step ${step[0]}: ${step[1]}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="tw-process-chapters-column">
              <div className="tw-process-mobile-progress" aria-live="polite">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black tracking-[.14em] text-[var(--tw-action)]">{steps[activeStep][0]} / 06</span>
                  <strong className="display-font text-xl text-[var(--tw-espresso)]">{steps[activeStep][1]}</strong>
                </div>
                <div className="tw-process-progress mt-2.5">
                  {steps.map((step, index) => (
                    <span key={step[0]} data-progress-step={index} data-active={index === activeStep} className="tw-process-progress-segment" />
                  ))}
                </div>
              </div>

              <div>
                {steps.map(([n, title, body], index) => (
                  <article key={n} data-process-step={index} data-active={activeStep === index} className="tw-process-step" aria-label={`Chapter ${n}: ${title}`}>
                    <div className="flex items-center justify-between gap-4">
                      <p className="eyebrow text-[var(--tw-action)]">Chapter {n}</p>
                      <span className="text-xs font-semibold tabular-nums">{n} / 06</span>
                    </div>
                    <h3 className="display-font mt-4">{title}</h3>
                    <p className="mt-3 max-w-xl text-sm leading-7">{body}</p>
                    <div className="mt-5 md:hidden">
                      <ProcessFrame stepIndex={index} />
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <motion.section
        id="quality"
        ref={qualityRef}
        style={reduceMotion ? undefined : { ["--tw-wipe-inset" as string]: qualityWipeInset }}
        className="tw-diagonal-wipe relative overflow-hidden bg-[var(--tw-dark)] px-5 py-24 text-[var(--tw-paper)] sm:px-10 lg:px-16"
      >
        <div className="pointer-events-none absolute inset-0 opacity-30">
          {HAS_EDITORIAL_BANNER_ASSET && !bannerImgFailed && (
            <Image
              src="/editorial/table-biryani.webp"
              alt=""
              fill
              sizes="100vw"
              className="object-cover"
              onError={() => setBannerImgFailed(true)}
            />
          )}
          <div className="tw-editorial-banner-mask absolute inset-0" />
        </div>

        <div className="relative z-10 mx-auto grid max-w-[1280px] gap-12 lg:grid-cols-[.85fr_1.15fr]">
          <Reveal>
            <p className="eyebrow text-[var(--tw-saffron)]">— What we take seriously</p>
            <h2 className="display-font mt-5 text-4xl leading-[.98] sm:text-6xl">
              Your rules aren’t just a prompt. <em className="text-white/75">They’re enforced.</em>
            </h2>
            <p className="mt-6 max-w-md text-sm leading-7 text-white/72">
              The assistant helps you explore. The server is responsible for enforcing the boundaries before a dish enters the cart or an order is placed.
            </p>
          </Reveal>
          <div className="grid gap-0">
            {proof.map(([title, body], index) => (
              <Reveal key={title} delay={index * 0.05}>
                <article className="grid gap-3 border-t border-white/15 py-6 sm:grid-cols-[90px_1fr]">
                  <span className="text-[10px] font-black tracking-[.2em] text-[var(--tw-saffron)]">0{index + 1}</span>
                  <div>
                    <h3 className="display-font text-3xl">{title}</h3>
                    <p className="mt-2 max-w-xl text-sm leading-7 text-white/72">{body}</p>
                  </div>
                </article>
              </Reveal>
            ))}
          </div>
        </div>

        <div className="relative z-10 mx-auto mt-16 grid max-w-[1280px] gap-8 border-t border-white/15 pt-8 sm:grid-cols-3">
          <div><p className="display-font text-4xl">8</p><p className="mt-2 text-xs text-white/65">Typed MCP tools for discovery, menu, cart, preview and order lifecycle.</p></div>
          <div><p className="display-font text-4xl">Neon</p><p className="mt-2 text-xs text-white/65">Persistent profiles, carts, conversations, confirmations and orders.</p></div>
          <div><p className="display-font text-4xl">18 / 25</p><p className="mt-2 text-xs text-white/65">Latest measured evaluation snapshot published honestly — not inflated.</p></div>
        </div>
      </motion.section>

      <section className="px-5 py-24 sm:px-10 lg:px-16">
        <div className="mx-auto grid max-w-[1280px] items-center gap-10 rounded-[32px] border border-[var(--tw-line)] bg-[var(--tw-paper)] p-7 shadow-[0_22px_70px_rgba(31,23,18,.06)] sm:p-12 lg:grid-cols-[1fr_auto]">
          <Reveal>
            <p className="eyebrow text-[var(--tw-action)]">One concierge. Wherever you work.</p>
            <h2 className="display-font mt-4 text-4xl leading-none sm:text-6xl">Bring Genie to your AI assistant.</h2>
            <p className="mt-5 max-w-xl text-sm leading-7 text-[var(--tw-muted)]">Connect Claude, Cursor or MCP Inspector. Use the same policy-aware tools and let Genie handle the careful parts of ordering.</p>
            <p className="mt-4 text-xs text-[var(--tw-muted)]">MCP endpoint: <code className="rounded bg-[var(--tw-cream-2)] px-2 py-1">/mcp</code></p>
          </Reveal>
          <Reveal delay={0.08}>
            <div className="flex flex-col gap-3 sm:min-w-[220px]">
              <Link href="/mcp-info"><Button tone="dark" className="w-full px-7 py-4">Connect MCP →</Button></Link>
              <Link href="/signup"><Button tone="outline" className="w-full px-7 py-4">Meet Genie</Button></Link>
            </div>
          </Reveal>
        </div>
      </section>

      <footer className="flex flex-col justify-between gap-4 border-t border-[var(--tw-line)] px-5 py-8 text-xs text-[var(--tw-muted)] sm:flex-row sm:px-10 lg:px-16">
        <Brand />
        <span>Claude · Cursor · MCP Inspector</span>
        <span>© 2026 Twiggy Genie</span>
      </footer>
    </main>
  );
}
