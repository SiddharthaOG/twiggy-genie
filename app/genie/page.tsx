import { redirect } from "next/navigation";
import { getSessionUser } from "@/src/server/auth/session";
import { AppNav } from "@/components/ui/app-nav";
import { GenieChat } from "@/components/chat/genie-chat";

export default async function GeniePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <main className="tw-app-page min-h-screen">
      <AppNav active="genie" />
      <div className="tw-genie-page-shell mx-auto max-w-[1600px] px-3 pb-24 pt-5 sm:px-6 sm:pt-7 xl:pb-8">
        <div className="tw-genie-page-head">
          <div>
            <p className="eyebrow text-[var(--tw-action)]">Today’s table · {user.name ?? "there"}</p>
            <h1 className="display-font mt-3">What are we eating?</h1>
            <p className="mt-2 text-sm text-[var(--tw-muted)]">Your preferences shape the search. Your approval shapes the order.</p>
          </div>
          <div className="tw-page-note">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--tw-espresso)] text-lg text-[var(--tw-saffron)]">✳</span>
            <span><strong>Your rules are the recipe.</strong><br />Diet, allergens and budget are checked before the basket and again before placement.</span>
          </div>
        </div>
        <GenieChat />
      </div>
    </main>
  );
}
