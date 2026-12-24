"use client";
import { useState } from "react";
import { AppNav } from "@/components/ui/app-nav";
import { Button } from "@/components/ui/button";
export default function McpInfoPage(){
 const [copied,setCopied]=useState(false);
 const endpoint=typeof window==="undefined"?"https://YOUR-APP.vercel.app/mcp":window.location.origin+"/mcp";
 async function copy(){await navigator.clipboard.writeText(endpoint);setCopied(true);setTimeout(()=>setCopied(false),1600);}
 const command='curl -X POST https://YOUR-APP.vercel.app/api/eval/token \\\n  -H "Content-Type: application/json" \\\n  -d \'{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}\'';
 return <main className="min-h-screen bg-[var(--tw-cream)]"><AppNav/><div className="mx-auto max-w-3xl px-5 py-12"><p className="eyebrow text-[var(--tw-action)]">Bring your own assistant</p><h1 className="display-font mt-3 text-5xl">Connect Twiggy to MCP.</h1><p className="mt-4 text-sm leading-7 text-[var(--tw-muted)]">Twiggy Genie exposes the same restaurant, menu, cart and order capabilities to compatible MCP clients. Every request uses a user-scoped bearer token.</p>
 <section className="card mt-8 p-6"><p className="eyebrow text-[var(--tw-muted)]">Remote Streamable HTTP endpoint</p><div className="mt-2 flex flex-wrap items-center gap-3"><code className="min-w-0 flex-1 break-all rounded-xl bg-[var(--tw-espresso)] p-4 text-xs text-[var(--tw-cream)]">{endpoint}</code><Button className="tw-copy-trigger" tone="saffron" onClick={()=>void copy()}>{copied?"Copied":"Copy URL"}</Button></div>
 <h2 className="display-font mt-7 text-2xl">Get an evaluation token</h2><pre className="mt-3 overflow-x-auto rounded-xl bg-[var(--tw-espresso)] p-4 text-xs leading-6 text-[var(--tw-cream)]">{command}</pre><p className="mt-3 text-xs leading-6 text-[var(--tw-muted)]">Use the returned token as <code>Authorization: Bearer TOKEN</code>. Evaluation tokens are stored hashed and expire no earlier than 15 February 2027.</p></section>
 <section className="mt-6 rounded-2xl bg-white/70 p-6"><p className="eyebrow text-[var(--tw-muted)]">Available tools</p><div className="mt-3 grid gap-2 sm:grid-cols-2">{["search_restaurants","get_menu","add_to_cart","view_cart","preview_order","place_order","track_order","cancel_order"].map(name=><code key={name} className="rounded-lg bg-[var(--tw-cream)] px-3 py-2 text-xs">{name}</code>)}</div></section>
 </div></main>;
}
