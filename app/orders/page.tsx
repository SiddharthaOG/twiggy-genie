import { redirect } from "next/navigation";
import { getSessionUser } from "@/src/server/auth/session";
import { AppNav } from "@/components/ui/app-nav";
import { OrdersList } from "@/components/orders/orders-list";
export default async function OrdersPage(){
 const user=await getSessionUser();if(!user)redirect("/login");
 return <main className="min-h-screen bg-[var(--tw-cream)]"><AppNav active="orders"/><div className="mx-auto max-w-4xl px-5 py-10"><p className="eyebrow text-[var(--tw-action)]">Your table, remembered</p><h1 className="display-font mt-2 text-5xl">Order history</h1><p className="mt-2 mb-7 text-sm text-[var(--tw-muted)]">Everything you have ordered through Genie.</p><OrdersList/></div></main>;
}
