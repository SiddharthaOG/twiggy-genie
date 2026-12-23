"use client";
import { useCallback,useEffect,useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
type Detail={order_id:string;status:string;eta_minutes:number|null;can_cancel:boolean;timeline:Array<{status:string;at:string}>;restaurant:{name:string}|null};
export function OrderDetail({id}:{id:string}){
 const [data,setData]=useState<Detail|null>(null);const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 const refresh=useCallback(async()=>{const r=await fetch("/api/orders/"+id,{cache:"no-store"});const b=await r.json();if(!r.ok)throw new Error(b.error?.message??"Order not found.");setData(b as Detail);},[id]);
 // Synchronize remote order state on initial load and then poll.
 // eslint-disable-next-line react-hooks/set-state-in-effect
 useEffect(()=>{let active=true;void refresh().catch(e=>{if(active)setError(e instanceof Error?e.message:"Could not load order.");});const timer=window.setInterval(()=>{void refresh().catch(()=>undefined);},10000);return()=>{active=false;window.clearInterval(timer);};},[refresh]);
 async function cancel(){setBusy(true);setError("");try{const r=await fetch("/api/orders/"+id,{method:"DELETE"});const b=await r.json();if(!r.ok)throw new Error(b.error?.message??"Could not cancel order.");await refresh();}catch(e){setError(e instanceof Error?e.message:"Could not cancel order.");}finally{setBusy(false);}}
 if(error&&!data)return <div className="card p-6 text-sm text-red-700">{error}</div>;
 if(!data)return <div className="card p-6 text-sm text-[var(--tw-muted)]">Tracking your order…</div>;
 const statuses=["PLACED","ACCEPTED","PREPARING","OUT_FOR_DELIVERY","DELIVERED"];
 const reached=new Set(data.timeline.map(x=>x.status));
 return <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
  <section className="card p-6"><p className="eyebrow text-[var(--tw-action)]">Live order status</p><h2 className="display-font mt-2 text-4xl">{data.status.replaceAll("_"," ")}</h2><p className="mt-2 text-sm text-[var(--tw-muted)]">{data.restaurant?.name??"Twiggy restaurant"} · {data.eta_minutes===null?"ETA unavailable":data.eta_minutes+" min estimate"}</p>
   <div className="mt-8 space-y-4">{statuses.map((status,index)=>{const reachedAt=data.timeline.find(x=>x.status===status)?.at;return <div key={status} className="flex items-center gap-3"><span className={"grid h-8 w-8 place-items-center rounded-full text-xs font-bold "+(reached.has(status)?"bg-[var(--tw-basil)] text-white":"bg-[var(--tw-espresso)]/5 text-[var(--tw-muted)]")}>{reached.has(status)?"✓":index+1}</span><div className="flex-1"><p className={"text-sm font-semibold "+(reached.has(status)?"text-[var(--tw-espresso)]":"text-[var(--tw-muted)]")}>{status.replaceAll("_"," ")}</p><p className="text-[10px] text-[var(--tw-muted)]">{reachedAt?new Date(reachedAt).toLocaleTimeString("en-IN"):"Waiting"}</p></div></div>;})}</div>
  </section>
  <aside className="card h-fit p-5"><p className="eyebrow text-[var(--tw-muted)]">Need a hand?</p><p className="mt-2 text-sm leading-6">Order updates refresh automatically while this page is open.</p>{data.can_cancel&&<Button tone="outline" className="mt-5 w-full" disabled={busy} onClick={()=>void cancel()}>{busy?"Cancelling…":"Cancel order"}</Button>}{error&&<p role="alert" className="mt-3 text-xs text-red-700">{error}</p>}<Link href="/genie" className="mt-4 block text-center text-xs font-bold underline underline-offset-4">Ask Genie again</Link></aside>
 </div>;
}
