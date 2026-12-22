"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "../ui/button";
import { Brand } from "../ui/brand";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const signup = mode === "signup";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const data = new FormData(event.currentTarget);
    const payload = signup ? {
      name: String(data.get("name") ?? ""), email: String(data.get("email") ?? ""),
      password: String(data.get("password") ?? ""), city: String(data.get("city") ?? "Hyderabad"),
      diet: String(data.get("diet") ?? "veg"),
      allergens: String(data.get("allergens") ?? "").split(",").map((x) => x.trim()).filter(Boolean),
      budget: Number(data.get("budget") ?? 500)
    } : { email: String(data.get("email") ?? ""), password: String(data.get("password") ?? "") };
    try {
      const response = await fetch(signup ? "/api/auth/signup" : "/api/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Authentication failed.");
      router.push(signup ? "/onboarding" : "/genie"); router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Something went wrong."); }
    finally { setBusy(false); }
  }

  return (
    <main className="grid min-h-screen bg-[var(--tw-cream)] lg:grid-cols-[1.05fr_.95fr]">
      <section className="relative hidden overflow-hidden bg-[var(--tw-espresso)] p-12 text-[var(--tw-paper)] lg:flex lg:flex-col lg:justify-between">
        <Brand />
        <div className="relative z-10 max-w-xl pb-12">
          <p className="eyebrow mb-5 text-[var(--tw-saffron)]">Good food. Clear decisions.</p>
          <h1 className="display-font text-6xl leading-[.98] xl:text-7xl">A little more <span className="text-[var(--tw-saffron)]">magic</span> before the first bite.</h1>
          <p className="mt-6 max-w-md text-sm leading-7 text-white/60">Genie finds food that fits your taste and your hard rules, then asks before it orders.</p>
        </div>
        <div className="absolute -right-20 top-1/4 h-[470px] w-[470px] rounded-full border border-[var(--tw-saffron)]/20" />
        <div className="absolute -right-5 top-[32%] h-[340px] w-[340px] rounded-full bg-[var(--tw-action)]/15 blur-2xl" />
        <p className="text-xs text-white/35">Twiggy Genie · Food, thoughtfully delivered.</p>
      </section>
      <section className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-10 lg:hidden"><Brand /></div>
          <p className="eyebrow text-[var(--tw-action)]">{signup ? "Let's get started" : "Welcome back"}</p>
          <h2 className="display-font mt-3 text-5xl">{signup ? "Make room for good." : "Come hungry."}</h2>
          <p className="mt-3 text-sm leading-6 text-[var(--tw-muted)]">{signup ? "Set your food rules once. Genie will keep them in mind." : "Your next good meal is just a sentence away."}</p>
          <form onSubmit={submit} className="mt-8 space-y-4">
            {signup && <label className="block text-xs font-bold">Name<input className="input mt-2" name="name" autoComplete="name" required /></label>}
            <label className="block text-xs font-bold">Email<input className="input mt-2" type="email" name="email" autoComplete="email" required /></label>
            <label className="block text-xs font-bold">Password<input className="input mt-2" type="password" name="password" autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 10 : 1} required /></label>
            {signup && <>
              <label className="block text-xs font-bold">City<select name="city" className="input mt-2"><option>Hyderabad</option><option>Bengaluru</option><option>Mumbai</option><option>Delhi</option><option>Pune</option><option>Chennai</option></select></label>
              <label className="block text-xs font-bold">Diet<select name="diet" className="input mt-2"><option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option></select></label>
              <label className="block text-xs font-bold">Allergens <span className="font-normal text-[var(--tw-muted)]">(comma separated)</span><input className="input mt-2" name="allergens" placeholder="peanuts, dairy" /></label>
              <label className="block text-xs font-bold">Default budget (₹)<input className="input mt-2" type="number" name="budget" min="0" defaultValue="500" /></label>
            </>}
            {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <Button type="submit" disabled={busy} className="w-full" tone="dark">{busy ? "One moment…" : signup ? "Create account" : "Log in"} <span aria-hidden>→</span></Button>
          </form>
          <p className="mt-6 text-sm text-[var(--tw-muted)]">{signup ? "Already have an account?" : "New to Twiggy Genie?"} <Link className="font-bold text-[var(--tw-espresso)] underline decoration-[var(--tw-action)] underline-offset-4" href={signup ? "/login" : "/signup"}>{signup ? "Log in" : "Create account"}</Link></p>
        </div>
      </section>
    </main>
  );
}
