"use client";

import Link from "next/link";
import { Brand } from "./brand";
import { Button } from "./button";

export function AppNav({ active = "" }: { active?: string }) {
  return (
    <header className="flex items-center justify-between border-b border-[var(--tw-line)] px-5 py-4 md:px-8">
      <Brand />
      <nav className="hidden items-center gap-6 text-sm text-[var(--tw-muted)] md:flex">
        <Link className={active === "genie" ? "tw-nav-link font-bold text-[var(--tw-espresso)]" : "tw-nav-link hover:text-[var(--tw-espresso)]"} href="/genie">Genie</Link>
        <Link className={active === "orders" ? "tw-nav-link font-bold text-[var(--tw-espresso)]" : "tw-nav-link hover:text-[var(--tw-espresso)]"} href="/orders">Orders</Link>
        <Link href="/mcp-info" className="tw-nav-link hover:text-[var(--tw-espresso)]">Connect MCP</Link>
      </nav>
      <Link href="/genie"><Button tone="saffron" className="px-4 py-2.5">Open Genie <span aria-hidden>↗</span></Button></Link>
    </header>
  );
}
