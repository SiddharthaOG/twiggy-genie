import { redirect } from "next/navigation";
import { getSessionUser } from "@/src/server/auth/session";
import { AppNav } from "@/components/ui/app-nav";
import { OrderDetail } from "@/components/orders/order-detail";
export default async function OrderPage({params}:{params:Promise<{id:string}>}){
 const user=await getSessionUser();if(!user)redirect("/login");
 const {id}=await params;
 return <main className="min-h-screen bg-[var(--tw-cream)]"><AppNav active="orders"/><div className="mx-auto max-w-5xl px-5 py-10"><p className="eyebrow text-[var(--tw-action)]">Order tracking</p><h1 className="display-font my-3 text-5xl">On its way.</h1><OrderDetail id={id}/></div></main>;
}
