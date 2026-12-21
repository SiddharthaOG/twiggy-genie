"use client";
import { useEffect,useState } from "react";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/ui/app-nav";
import { Button } from "@/components/ui/button";
export default function OnboardingPage(){
 const router=useRouter();const [profile,setProfile]=useState({address:"",city:"Hyderabad",diet:"veg",allergens:"",budget:"500"});
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 useEffect(()=>{void fetch("/api/profile").then(async r=>{if(r.status===401){router.push("/login");return;}if(r.ok){const p=await r.json();setProfile({address:p.address??"",city:p.city,diet:p.diet,allergens:(p.allergens??[]).join(", "),budget:String(p.defaultBudget)});}});},[router]);
 async function save(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");try{const r=await fetch("/api/profile",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({address:profile.address||null,city:profile.city,diet:profile.diet,allergens:profile.allergens.split(",").map(x=>x.trim()).filter(Boolean),budget:Number(profile.budget)})});const b=await r.json();if(!r.ok)throw new Error(b.error?.message??"Could not save profile.");router.push("/genie");}catch(err){setError(err instanceof Error?err.message:"Could not save profile.");}finally{setBusy(false);}}
 return <main className="min-h-screen bg-[#fff6e9]"><AppNav/><div className="mx-auto max-w-2xl px-5 py-12"><p className="eyebrow text-[#fb8500]">Your hard rules</p><h1 className="display-font mt-3 text-5xl">Set the table.</h1><p className="mt-3 max-w-lg text-sm leading-7 text-[#8a7a6a]">These preferences guide every search and are enforced by the server before a dish can enter your cart.</p><form onSubmit={save} className="card mt-8 space-y-5 p-6 sm:p-8">
 <label className="block text-xs font-bold">Delivery address <span className="font-normal text-[#8a7a6a]">(optional for evaluation)</span><input className="input mt-2" value={profile.address} onChange={e=>setProfile({...profile,address:e.target.value})} placeholder="Apartment, street, landmark"/></label>
 <div className="grid gap-4 sm:grid-cols-2"><label className="block text-xs font-bold">City<select className="input mt-2" value={profile.city} onChange={e=>setProfile({...profile,city:e.target.value})}>{["Hyderabad","Bengaluru","Mumbai","Delhi","Pune","Chennai"].map(x=><option key={x}>{x}</option>)}</select></label><label className="block text-xs font-bold">Diet<select className="input mt-2" value={profile.diet} onChange={e=>setProfile({...profile,diet:e.target.value})}><option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option></select></label></div>
 <label className="block text-xs font-bold">Allergens to avoid<input className="input mt-2" value={profile.allergens} onChange={e=>setProfile({...profile,allergens:e.target.value})} placeholder="peanuts, dairy, gluten"/></label>
 <label className="block text-xs font-bold">Default budget (₹)<input className="input mt-2" type="number" min="0" value={profile.budget} onChange={e=>setProfile({...profile,budget:e.target.value})}/><span className="mt-1 block font-normal text-[#8a7a6a]">Orders above this amount require acknowledgement; it is not an absolute spending cap.</span></label>
 <div className="rounded-2xl bg-[#2a9d8f]/10 p-4 text-xs leading-6 text-[#246f66]">Genie cannot override your diet or allergen rules, even when a restaurant description suggests otherwise.</div>
 {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<Button type="submit" disabled={busy} className="w-full" tone="saffron">{busy?"Saving…":"Save food profile →"}</Button>
 </form></div></main>;
}
