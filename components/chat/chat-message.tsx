export function ChatMessage({ role, text }: { role: "user" | "assistant"; text: string }) {
  const user = role === "user";
  return (
    <div className={user ? "flex justify-end" : "flex justify-start"}>
      <div className={user
        ? "max-w-[88%] rounded-[22px] rounded-br-md bg-[var(--tw-espresso)] px-4 py-3 text-sm leading-6 text-[var(--tw-paper)]"
        : "max-w-[92%] rounded-[22px] rounded-bl-md border border-[var(--tw-line)] bg-white/75 px-4 py-3 text-sm leading-6 text-[var(--tw-cocoa)]"}>
        {text}
      </div>
    </div>
  );
}
