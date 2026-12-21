export function ChatMessage({ role, text }: { role: "user" | "assistant"; text: string }) {
  const user = role === "user";
  return (
    <div className={user ? "flex justify-end" : "flex justify-start"}>
      <div className={user
        ? "max-w-[88%] rounded-[22px] rounded-br-md bg-[#1b1410] px-4 py-3 text-sm leading-6 text-[#fffdf8]"
        : "max-w-[92%] rounded-[22px] rounded-bl-md border border-[#2b2118]/10 bg-white/75 px-4 py-3 text-sm leading-6 text-[#2b2118]"}>
        {text}
      </div>
    </div>
  );
}
