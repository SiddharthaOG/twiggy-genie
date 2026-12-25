"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Brand } from "./brand";
import { Button } from "./button";

export type NavItem = {
  href: string;
  label: string;
  key: string;
};

const APP_LINKS: NavItem[] = [
  { href: "/genie", label: "Genie", key: "genie" },
  { href: "/orders", label: "Orders", key: "orders" },
  { href: "/mcp-info", label: "Connect MCP", key: "mcp-info" }
];

type FloatingNavProps = {
  active?: string;
  links?: NavItem[];
  cta?: { href: string; label: string; tone?: "accent" | "dark" | "saffron" } | null;
  className?: string;
};

export function FloatingNav({
  active = "",
  links = APP_LINKS,
  cta,
  className = ""
}: FloatingNavProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const firstLinkRef = useRef<HTMLAnchorElement | null>(null);
  const wasOpenRef = useRef(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!menuOpen) {
      if (wasOpenRef.current) {
        triggerRef.current?.focus();
        wasOpenRef.current = false;
      }
      return;
    }
    wasOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const raf = window.requestAnimationFrame(() => firstLinkRef.current?.focus());

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [menuOpen]);

  return (
    <header className={"sticky top-3 z-40 px-3 sm:px-6 lg:px-10 " + className}>
      <div className="tw-floating-nav mx-auto flex max-w-[1440px] items-center justify-between gap-4 rounded-full border border-[var(--tw-line)] bg-[var(--tw-paper)]/82 px-4 py-2.5 shadow-[0_12px_36px_rgba(31,23,18,.08)] backdrop-blur-md sm:px-5">
        <Brand />
        <nav aria-label="Primary" className="hidden items-center gap-7 text-sm text-[var(--tw-muted)] md:flex">
          {links.map((item) => {
            const isActive = active === item.key;
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={isActive ? "tw-nav-link font-bold text-[var(--tw-espresso)]" : "tw-nav-link hover:text-[var(--tw-espresso)]"}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {cta && (
            <Link href={cta.href} className="hidden sm:inline-flex">
              <Button tone={cta.tone ?? "saffron"} className="px-4 py-2.5 text-xs sm:text-sm">
                {cta.label} <span aria-hidden="true">↗</span>
              </Button>
            </Link>
          )}
          <button
            ref={triggerRef}
            type="button"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
            aria-controls="tw-mobile-nav-drawer"
            onClick={() => setMenuOpen((open) => !open)}
            className="grid h-11 w-11 place-items-center rounded-full border border-[var(--tw-line)] bg-white/80 text-[var(--tw-espresso)] transition-colors hover:bg-[var(--tw-cream-2)] md:hidden"
          >
            <span className="flex flex-col gap-1.5" aria-hidden="true">
              <span className={"block h-0.5 w-4 rounded-full bg-current transition-transform duration-200 " + (menuOpen ? "translate-y-[4px] rotate-45" : "")} />
              <span className={"block h-0.5 w-4 rounded-full bg-current transition-transform duration-200 " + (menuOpen ? "-translate-y-[4px] -rotate-45" : "")} />
            </span>
          </button>
        </div>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <>
            <motion.button
              type="button"
              aria-label="Close navigation menu"
              className="fixed inset-0 z-30 bg-[var(--tw-espresso)]/35 backdrop-blur-[2px] md:hidden"
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.18 }}
              onClick={() => setMenuOpen(false)}
            />
            <motion.div
              id="tw-mobile-nav-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Navigation menu"
              className="absolute right-3 top-[66px] z-40 w-[min(320px,calc(100vw-24px))] rounded-3xl border border-[var(--tw-line)] bg-[var(--tw-paper)]/96 p-4 shadow-[0_24px_60px_rgba(31,23,18,.2)] backdrop-blur-xl md:hidden"
              initial={reduceMotion ? false : { opacity: 0, y: -10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -8, scale: 0.97 }}
              transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <nav aria-label="Mobile" className="flex flex-col gap-1">
                {links.map((item, index) => {
                  const isActive = active === item.key;
                  return (
                    <Link
                      key={item.key}
                      ref={index === 0 ? firstLinkRef : undefined}
                      href={item.href}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => setMenuOpen(false)}
                      className={"flex min-h-11 items-center justify-between rounded-2xl px-4 text-sm transition-colors " + (isActive ? "bg-[var(--tw-cream-2)] font-bold text-[var(--tw-espresso)]" : "text-[var(--tw-cocoa)] hover:bg-[var(--tw-cream)]")}
                    >
                      <span>{item.label}</span>
                      {isActive && <span className="h-2 w-2 rounded-full bg-[var(--tw-action)]" aria-hidden="true" />}
                    </Link>
                  );
                })}
              </nav>
              {cta && (
                <Link href={cta.href} onClick={() => setMenuOpen(false)} className="mt-3 block">
                  <Button tone={cta.tone ?? "saffron"} className="w-full justify-center py-3">
                    {cta.label} <span aria-hidden="true">↗</span>
                  </Button>
                </Link>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </header>
  );
}

export function AppNav({ active = "" }: { active?: string }) {
  const cta = active === "genie"
    ? { href: "/orders", label: "My Orders", tone: "dark" as const }
    : { href: "/genie", label: "Open Genie", tone: "saffron" as const };
  return <FloatingNav active={active} links={APP_LINKS} cta={cta} />;
}
