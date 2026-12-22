"use client";
import { useEffect,useState } from "react";
import Link from "next/link";
type Row={id:string;total:number;placedAt:string;restaurantName:string;tracking:{status:string;eta_minutes:number|null}};
export function OrdersList(){
 const [rows,setRows]=useState<Row[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");
 useEffect(()=>{void fetch("/api/orders",{cache:"no-store"}).then(async r=>{const b=await r.json();if(!r.ok)throw new Error(b.error?.message??"Could not load orders.");setRows(b.orders as Row[]);}).catch(e=>setError(e instanceof Error?e.message:"Could not load orders.")).finally(()=>setLoading(false));},[]);
 if(loading)return <div className="card p-6 text-sm text-[var(--tw-muted)]">Loading your orders…</div>;
 if(error)return <div role="alert" className="card p-6 text-sm text-red-700">{error}</div>;
 if(!rows.length)return <div className="card grid min-h-64 place-items-center p-8 text-center"><div><span className="text-4xl">🍲</span><h2 className="display-font mt-3 text-3xl">No orders yet.</h2><p className="mt-2 text-sm text-[var(--tw-muted)]">Ask Genie for something delicious.</p><Link href="/genie" className="mt-5 inline-flex rounded-full bg-[var(--tw-espresso)] px-5 py-3 text-xs font-bold text-white">Open Genie →</Link></div></div>;
 return <div className="grid gap-3">{rows.map(row=><Link href={"/orders/"+row.id} key={row.id} className="card flex items-center justify-between gap-4 p-5 transition hover:-translate-y-0.5"><div><p className="text-sm font-bold">{row.restaurantName}</p><p className="mt-1 text-xs text-[var(--tw-muted)]">{new Date(row.placedAt).toLocaleString("en-IN")}</p><span className="mt-3 inline-flex rounded-full bg-[var(--tw-basil)]/10 px-3 py-1 text-[10px] font-bold text-[var(--tw-basil)]">{row.tracking.status.replaceAll("_"," ")}</span></div><div className="text-right"><p className="display-font text-2xl">₹{row.total}</p><p className="mt-1 text-[10px] text-[var(--tw-muted)]">Track order →</p></div></Link>)}</div>;
}
