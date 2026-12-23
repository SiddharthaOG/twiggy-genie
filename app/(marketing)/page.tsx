"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { Brand } from "@/components/ui/brand";
import { Button } from "@/components/ui/button";
import { ConstraintChip } from "@/components/ui/constraint-chip";

export default function HomePage() {
  const reduceMotion = useReducedMotion();
  return (
    <main className="min-h-screen overflow-hidden bg-[var(--tw-cream)]">
      <header className="relative z-10 flex items-center justify-between px-5 py-5 sm:px-10 lg:px-16">
        <Brand />
        <nav className="hidden items-center gap-8 text-sm text-[var(--tw-muted)] sm:flex">
          <a href="#how" className="hover:text-[var(--tw-espresso)]">How it works</a>
          <Link href="/mcp-info" className="hover:text-[var(--tw-espresso)]">Connect MCP</Link>
          <Link href="/login" className="hover:text-[var(--tw-espresso)]">Log in</Link>
        </nav>
        <Link href="/signup"><Button tone="dark" className="px-4 py-2.5">Get started <span aria-hidden>↗</span></Button></Link>
      </header>
      <section className="relative mx-auto grid max-w-[1440px] items-center gap-10 px-5 pb-20 pt-10 sm:px-10 lg:min-h-[690px] lg:grid-cols-[1.04fr_.96fr] lg:px-16 lg:pt-0">
        <motion.div initial={reduceMotion?false:{opacity:0,y:18}} animate={{opacity:1,y:0}} transition={{duration:.55,ease:"easeOut"}} className="relative z-10">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-[var(--tw-line)] bg-white/65 px-4 py-2 text-[11px] font-bold tracking-[.12em] text-[var(--tw-muted)]"><span className="h-2 w-2 rounded-full bg-[var(--tw-basil)]" /> FOOD, WITH AN INTELLIGENT SIDEKICK</div>
          <h1 className="display-font max-w-[760px] text-[clamp(3.6rem,7.4vw,7rem)] leading-[.91] tracking-[-.065em]">Order food from <span className="text-[var(--tw-action)]">any AI</span> assistant.</h1>
          <p className="mt-7 max-w-xl text-base leading-8 text-[var(--tw-muted)] sm:text-lg">Tell Genie what you are craving. It finds the right meal, respects your food rules, shows you the basket and waits for your yes.</p>
          <div className="mt-8 flex flex-wrap gap-3"><Link href="/signup"><Button tone="saffron" className="px-7 py-4">Meet your Genie <span aria-hidden>→</span></Button></Link><Link href="/mcp-info"><Button tone="outline" className="px-7 py-4">Connect an MCP assistant</Button></Link></div>
          <div className="mt-8 flex flex-wrap gap-2"><ConstraintChip tone="green">Diet-aware</ConstraintChip><ConstraintChip tone="amber">Allergen-safe checks</ConstraintChip><ConstraintChip>Confirm before ordering</ConstraintChip></div>
        </motion.div>
        <motion.div initial={reduceMotion?false:{opacity:0,y:24,rotate:1.5}} animate={{opacity:1,y:0,rotate:0}} transition={{duration:.7,delay:.12,ease:"easeOut"}} className="relative mx-auto w-full max-w-[590px]">
          <div className="absolute -right-7 -top-8 h-44 w-44 rounded-full bg-[var(--tw-saffron)]/35 blur-3xl"/><div className="absolute -bottom-5 -left-8 h-44 w-44 rounded-full bg-[var(--tw-action)]/20 blur-3xl"/>
          <div className="relative overflow-hidden rounded-[34px] border border-[var(--tw-line)] bg-[var(--tw-paper)] p-4 shadow-[0_30px_90px_rgba(75,47,22,.14)] sm:p-6">
            <div className="flex items-center justify-between border-b border-[var(--tw-line)] pb-4"><div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-xl bg-[var(--tw-espresso)] text-lg text-[var(--tw-saffron)]">✳</span><div><p className="text-xs font-extrabold">Genie</p><p className="text-[10px] text-[var(--tw-muted)]">Your food concierge</p></div></div><span className="rounded-full bg-[var(--tw-basil)]/10 px-3 py-1 text-[10px] font-bold text-[var(--tw-basil)]">● Ready to help</span></div>
            <div className="py-5"><div className="ml-auto max-w-[88%] rounded-[20px] rounded-br-md bg-[var(--tw-espresso)] px-4 py-3 text-sm leading-6 text-white">Something spicy under ₹300, no peanuts. I&apos;m vegetarian.</div><div className="mt-4 max-w-[94%] rounded-[20px] rounded-bl-md bg-[var(--tw-cream)] px-4 py-3 text-sm leading-6">On it. I’ll find a spicy vegetarian option, keep peanuts out, and check the delivery time.</div><div className="mt-4 space-y-2 rounded-2xl border border-[var(--tw-line)] p-3"><div className="flex items-center justify-between text-[11px] font-bold"><span>Checking your order rules</span><span className="text-[var(--tw-basil)]">✓ Verified</span></div><div className="flex flex-wrap gap-2"><ConstraintChip tone="green">Vegetarian</ConstraintChip><ConstraintChip tone="amber">No peanuts</ConstraintChip><ConstraintChip>Under ₹300</ConstraintChip></div><div className="flex items-center justify-between border-t border-[var(--tw-line)] pt-3 text-xs"><span className="text-[var(--tw-muted)]">Sample basket</span><strong className="display-font text-xl">₹278</strong></div></div><div className="mt-4 flex items-center justify-between rounded-xl bg-[var(--tw-espresso)] px-4 py-3 text-xs text-white"><span>Preview first. You decide.</span><span className="text-[var(--tw-saffron)]">Awaiting your yes →</span></div></div>
          </div>
          <div className="absolute -bottom-6 -right-1 rotate-2 rounded-2xl border border-[var(--tw-line)] bg-white px-4 py-3 shadow-lg sm:-right-8"><p className="eyebrow text-[var(--tw-muted)]">One promise</p><p className="mt-1 text-xs font-bold">Your rules are the recipe.</p></div>
        </motion.div>
      </section>
      <section id="how" className="border-y border-[var(--tw-line)] bg-[var(--tw-paper)] px-5 py-12 sm:px-10 lg:px-16"><div className="mx-auto max-w-[1280px]"><p className="eyebrow text-[var(--tw-action)]">A calmer way to order</p><div className="mt-5 grid gap-5 sm:grid-cols-5">{[["01","Search","Find restaurants that fit."],["02","Choose","Check dishes and allergens."],["03","Basket","Build your order together."],["04","Confirm","Preview, then say yes."],["05","Track","Follow it to your door."]].map(([n,title,text])=><div key={n} className="border-l-2 border-[var(--tw-saffron)] pl-4"><p className="text-[10px] font-black text-[var(--tw-action)]">{n}</p><h3 className="display-font mt-2 text-2xl">{title}</h3><p className="mt-1 text-xs leading-5 text-[var(--tw-muted)]">{text}</p></div>)}</div></div></section>
      <footer className="flex flex-col justify-between gap-4 px-5 py-8 text-xs text-[var(--tw-muted)] sm:flex-row sm:px-10 lg:px-16"><Brand /><span>Works with Claude · Cursor · MCP Inspector</span><span>© 2026 Twiggy Genie</span></footer>
    </main>
  );
}
