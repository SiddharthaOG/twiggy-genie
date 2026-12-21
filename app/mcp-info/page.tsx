"use client";
import { useState } from "react";
import { AppNav } from "@/components/ui/app-nav";
import { Button } from "@/components/ui/button";
export default function McpInfoPage(){
 const [copied,setCopied]=useState(false);
 const endpoint=typeof window==="undefined"?"https://YOUR-APP.vercel.app/mcp":window.location.origin+"/mcp";
 async function copy(){await navigator.clipboard.writeText(endpoint);setCopied(true);setTimeout(()=>setCopied(false),1600);}
 const command='curl -X POST https://YOUR-APP.vercel.app/api/eval/token \\\n  -H "Content-Type: application/json" \\\n  -d \'{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}\'';
 return <main className="min-h-screen bg-[#fff6e9]"><AppNav/><div className="mx-auto max-w-3xl px-5 py-12"><p className="eyebrow text-[#fb8500]">Bring your own assistant</p><h1 className="display-font mt-3 text-5xl">Connect Twiggy to MCP.</h1><p className="mt-4 text-sm leading-7 text-[#8a7a6a]">Twiggy Genie exposes the same restaurant, menu, cart and order capabilities to compatible MCP clients. Every request uses a user-scoped bearer token.</p>
 <section className="card mt-8 p-6"><p className="eyebrow text-[#8a7a6a]">Remote Streamable HTTP endpoint</p><div className="mt-2 flex flex-wrap items-center gap-3"><code className="min-w-0 flex-1 break-all rounded-xl bg-[#1b1410] p-4 text-xs text-[#fff6e9]">{endpoint}</code><Button tone="saffron" onClick={()=>void copy()}>{copied?"Copied":"Copy URL"}</Button></div>
 <h2 className="display-font mt-7 text-2xl">Get an evaluation token</h2><pre className="mt-3 overflow-x-auto rounded-xl bg-[#1b1410] p-4 text-xs leading-6 text-[#fff6e9]">{command}</pre><p className="mt-3 text-xs leading-6 text-[#8a7a6a]">Use the returned token as <code>Authorization: Bearer TOKEN</code>. Evaluation tokens are stored hashed and expire no earlier than 15 February 2027.</p></section>
 <section className="mt-6 rounded-2xl bg-white/70 p-6"><p className="eyebrow text-[#8a7a6a]">Available tools</p><div className="mt-3 grid gap-2 sm:grid-cols-2">{["search_restaurants","get_menu","add_to_cart","view_cart","preview_order","place_order","track_order","cancel_order"].map(name=><code key={name} className="rounded-lg bg-[#fff6e9] px-3 py-2 text-xs">{name}</code>)}</div></section>
 </div></main>;
}
