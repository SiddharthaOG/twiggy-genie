import { redirect } from "next/navigation";
import { getSessionUser } from "@/src/server/auth/session";
import { AppNav } from "@/components/ui/app-nav";
import { GenieChat } from "@/components/chat/genie-chat";
export default async function GeniePage(){
 const user=await getSessionUser();if(!user)redirect("/login");
 return <main className="min-h-screen bg-[var(--tw-cream)]"><AppNav active="genie"/><div className="mx-auto max-w-[1500px] px-4 py-5 sm:px-8 sm:py-8"><div className="mb-5"><p className="eyebrow text-[var(--tw-action)]">Good evening, {user.name??"there"}</p><h1 className="display-font mt-2 text-4xl">What are we eating?</h1><p className="mt-1 text-sm text-[var(--tw-muted)]">Your profile rules stay on. You stay in control.</p></div><GenieChat/></div></main>;
}
