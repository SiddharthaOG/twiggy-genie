"use client";

import Link from "next/link";
import { Brand } from "./brand";
import { Button } from "./button";

export function AppNav({ active = "" }: { active?: string }) {
  return (
    <header className="flex items-center justify-between border-b border-[#2b2118]/10 px-5 py-4 md:px-8">
      <Brand />
      <nav className="hidden items-center gap-6 text-sm text-[#8a7a6a] md:flex">
        <Link className={active === "genie" ? "font-bold text-[#1b1410]" : "hover:text-[#1b1410]"} href="/genie">Genie</Link>
        <Link className={active === "orders" ? "font-bold text-[#1b1410]" : "hover:text-[#1b1410]"} href="/orders">Orders</Link>
        <Link href="/mcp-info" className="hover:text-[#1b1410]">Connect MCP</Link>
      </nav>
      <Link href="/genie"><Button tone="saffron" className="px-4 py-2.5">Open Genie <span aria-hidden>↗</span></Button></Link>
    </header>
  );
}
