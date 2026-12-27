"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type UIMessage } from "ai";
import { DefaultChatTransport } from "ai";
import { useChat } from "@ai-sdk/react";
import { CartPanel } from "@/components/cart/cart-panel";
import { useBackground } from "@/components/ui/background-provider";
import { Button } from "@/components/ui/button";
import { ConstraintChip } from "@/components/ui/constraint-chip";
import { completedCartToolKey } from "./cart-tool-invalidation";
import { ToolTrace } from "./tool-trace";
import { ChatMessage } from "./chat-message";
import { PlacedOrderCard, type OrderSnapshot } from "@/components/orders/placed-order-card";
import { LanguageSelector } from "@/components/chat/language-selector";
import { requestOrderConfirmation } from "@/components/chat/confirm-order";
import { DiscoveryPanel } from "@/components/discovery/discovery-panel";

type Conversation = {
  id: string;
  state: "IDLE" | "AWAITING_CONFIRMATION" | "AWAITING_HIGH_VALUE";
  pendingAcknowledgements: string[];
  messages?: UIMessage[];
};
type Preview = {
  confirmation_id: string;
  restaurant: { name: string };
  items: Array<{ name: string; quantity: number; unit_price: number }>;
  total: number;
  eta_minutes: number;
  acknowledgements_required: string[];
};
type ChatPart = {
  type: string;
  id?: string;
  toolCallId?: string;
  text?: string;
  state?: string;
  toolName?: string;
  output?: unknown;
  result?: unknown;
  data?: { kind?: string; message?: string; warning?: string; preview?: Preview };
};

const CONVERSATION_STORAGE_KEY = "twiggy:conversationId";

function persistConversationId(id: string) {
  window.localStorage.setItem(CONVERSATION_STORAGE_KEY, id);
  const url = new URL(window.location.href);
  url.searchParams.set("c", id);
  window.history.replaceState(window.history.state, "", url);
}

function findOrderId(value: unknown, depth = 0): string | null {
  if (!value || typeof value !== "object" || depth > 4) return null;
  const record = value as Record<string, unknown>;
  for (const key of ["order_id", "orderId", "id"]) {
    if (typeof record[key] === "string") return record[key] as string;
  }
  return findOrderId(record.order ?? record.result ?? record.data, depth + 1);
}

async function fetchOrderSnapshot(id: string): Promise<OrderSnapshot | null> {
  const response = await fetch("/api/orders/" + id, { cache: "no-store" });
  if (!response.ok) return null;
  return await response.json() as OrderSnapshot;
}

export function GenieChat() {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [initialMessages, setInitialMessages] = useState<UIMessage[]>([]);
  const [setupError, setSetupError] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [reconfirm, setReconfirm] = useState(false);
  const [notice, setNotice] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [recentOrder, setRecentOrder] = useState<OrderSnapshot | null>(null);

  useEffect(() => {
    let active = true;

    async function initializeConversation() {
      const urlId = new URL(window.location.href).searchParams.get("c");
      const storedId = window.localStorage.getItem(CONVERSATION_STORAGE_KEY);
      const requestedId = urlId || storedId;

      if (requestedId) {
        try {
          const response = await fetch("/api/chat/session?id=" + encodeURIComponent(requestedId), { cache: "no-store" });
          if (response.ok) {
            const body = await response.json() as Conversation;
            if (!active) return;
            setInitialMessages(body.messages ?? []);
            setConversation({
              id: body.id,
              state: body.state,
              pendingAcknowledgements: body.pendingAcknowledgements ?? []
            });
            persistConversationId(body.id);
            return;
          }
        } catch {
          // A stale local conversation is replaced below with a fresh session.
        }
      }

      const response = await fetch("/api/chat/session", { method: "POST" });
      const body = await response.json() as { conversationId?: string; error?: { message?: string } };
      if (!response.ok || !body.conversationId) {
        throw new Error(body.error?.message ?? "Could not start Genie.");
      }
      if (!active) return;
      setInitialMessages([]);
      setConversation({ id: body.conversationId, state: "IDLE", pendingAcknowledgements: [] });
      persistConversationId(body.conversationId);
    }

    void initializeConversation().catch((cause) => {
      if (active) setSetupError(cause instanceof Error ? cause.message : "Could not start Genie.");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void fetch("/api/orders", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) return null;
      const body = await response.json() as { orders?: Array<{ id: string; placedAt: string }> };
      return body.orders?.[0] ?? null;
    }).then(async (latest) => {
      if (!latest || Date.now() - new Date(latest.placedAt).getTime() > 24 * 60 * 60 * 1000) return;
      const snapshot = await fetchOrderSnapshot(latest.id);
      if (active && snapshot) setRecentOrder(snapshot);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const onPreview = useCallback(async () => {
    if (!conversation) return;
    setPreviewError("");
    setNotice("");
    setReconfirm(false);
    setPreviewing(true);
    try {
      const response = await fetch("/api/cart/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: conversation.id })
      });
      const body = await response.json() as Preview & { error?: { error?: { message?: string }; message?: string } };
      if (!response.ok) throw new Error(body.error?.error?.message ?? body.error?.message ?? "Could not preview your cart.");
      setPreview(body);
      setRefreshKey((value) => value + 1);
      const stateResponse = await fetch("/api/chat/session?id=" + conversation.id, { cache: "no-store" });
      if (stateResponse.ok) {
        const state = await stateResponse.json() as Conversation;
        setConversation(state);
      }
    } catch (cause) {
      setPreviewError(cause instanceof Error ? cause.message : "Preview failed.");
    } finally {
      setPreviewing(false);
    }
  }, [conversation]);

  const approve = useCallback(async (): Promise<boolean> => {
    if (!conversation) return false;
    setConfirming(true);
    setPreviewError("");
    setNotice("");
    try {
      // The authenticated server resolves the pending confirmation ID from this conversation.
      // The browser sends no confirmation ID and cannot substitute or mint one.
      const { ok, body } = await requestOrderConfirmation(conversation.id, true);
      if (body.status === "reconfirm_required") {
        setReconfirm(true);
        setNotice(body.message ?? "One more confirmation is required.");
        return false;
      }
      if (!ok) throw new Error(body.error?.message ?? "Could not place order.");

      const orderId = body.orderId ?? findOrderId(body.result);
      let placedOrder = orderId ? await fetchOrderSnapshot(orderId) : null;
      if (!placedOrder) {
        const listResponse = await fetch("/api/orders", { cache: "no-store" });
        if (listResponse.ok) {
          const list = await listResponse.json() as { orders?: Array<{ id: string }> };
          const latestId = list.orders?.[0]?.id;
          if (latestId) placedOrder = await fetchOrderSnapshot(latestId);
        }
      }
      if (placedOrder) setRecentOrder(placedOrder);

      setNotice(body.status === "already_placed" ? "This order has already been placed." : "Your order is placed.");
      setPreview(null);
      setReconfirm(false);
      setConversation({ ...conversation, state: "IDLE", pendingAcknowledgements: [] });
      setRefreshKey((value) => value + 1);
      return true;
    } catch (cause) {
      setPreviewError(cause instanceof Error ? cause.message : "Confirmation failed.");
      return false;
    } finally {
      setConfirming(false);
    }
  }, [conversation]);

  if (setupError) return <div className="card p-6 text-sm text-[var(--tw-tomato)]" role="alert">{setupError}</div>;
  if (!conversation) {
    return (
      <div className="card flex min-h-[420px] flex-col gap-5 p-6" role="status" aria-live="polite" aria-label="Loading Genie">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-2xl tw-tool-trace-progress" />
          <div className="space-y-2">
            <div className="h-4 w-28 rounded-full tw-tool-trace-progress" />
            <div className="h-3 w-44 rounded-full bg-[var(--tw-cream-2)]" />
          </div>
        </div>
        <div className="space-y-3 pt-4">
          <div className="h-16 w-3/4 rounded-2xl bg-[var(--tw-cream)]" />
          <div className="ml-auto h-12 w-1/2 rounded-2xl bg-[var(--tw-cream-2)]" />
          <div className="h-20 w-2/3 rounded-2xl bg-[var(--tw-cream)]" />
        </div>
        <p className="mt-auto text-center text-xs text-[var(--tw-muted)]">Preparing your Genie…</p>
      </div>
    );
  }

  return (
    <ChatWorkspace
      key={conversation.id}
      conversationId={conversation.id}
      initialMessages={initialMessages}
      recentOrder={recentOrder}
      onPreview={onPreview}
      preview={preview}
      previewError={previewError}
      previewing={previewing}
      notice={notice}
      confirming={confirming}
      reconfirm={reconfirm}
      onApprove={approve}
      onDismissPreview={() => { setPreview(null); setPreviewError(""); }}
      refreshKey={refreshKey}
    />
  );
}

function ChatWorkspace({
  conversationId,
  initialMessages,
  recentOrder,
  onPreview,
  preview,
  previewError,
  previewing,
  notice,
  confirming,
  reconfirm,
  onApprove,
  onDismissPreview,
  refreshKey
}: {
  conversationId: string;
  initialMessages: UIMessage[];
  recentOrder: OrderSnapshot | null;
  onPreview: () => Promise<void>;
  preview: Preview | null;
  previewError: string;
  previewing: boolean;
  notice: string;
  confirming: boolean;
  reconfirm: boolean;
  onApprove: () => Promise<boolean>;
  onDismissPreview: () => void;
  refreshKey: number;
}) {
  const transport = useMemo(
    () => new DefaultChatTransport({ api: "/api/chat", body: { conversationId } }),
    [conversationId]
  );
  const { messages, sendMessage, status, error: chatError, stop, regenerate } = useChat({ transport, messages: initialMessages });
  const [input, setInput] = useState("");
  const [workspaceTab, setWorkspaceTab] = useState<"concierge" | "discover">("concierge");
  const processedCartParts = useRef(new Set<string>());
  const feedRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const submittingRef = useRef(false);
  const reduceMotion = useMemo(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    []
  );

  useEffect(() => {
    for (const message of messages) {
      for (const rawPart of message.parts) {
        const part = rawPart as ChatPart;
        const toolKey = completedCartToolKey(part, message.id);
        const isCartData = part.type.startsWith("data-") && part.type !== "data-server-guardrail";
        if (!toolKey && !isCartData) continue;
        const key = toolKey ?? part.id ?? message.id + ":" + part.type;
        if (processedCartParts.current.has(key)) continue;
        processedCartParts.current.add(key);
        const payload = part.output ?? part.result ?? part.data ?? null;
        window.dispatchEvent(new CustomEvent("twiggy:cart-updated", { detail: payload }));
      }
    }
  }, [messages]);

  const [dismissedPreviewId, setDismissedPreviewId] = useState<string | null>(null);
  const serverPreviewPart = useMemo(() => [...messages].reverse().flatMap((message) => [...message.parts].reverse())
    .map((part) => part as ChatPart)
    .find((part) => part.type === "data-server-guardrail" && part.data?.kind === "confirmation" && part.data.preview), [messages]);
  const serverPreview = serverPreviewPart?.id === dismissedPreviewId ? null : serverPreviewPart?.data?.preview ?? null;
  const shownPreview = preview ?? serverPreview;
  const { setPreviewActive } = useBackground();
  useEffect(() => {
    setPreviewActive(Boolean(shownPreview));
    return () => setPreviewActive(false);
  }, [shownPreview, setPreviewActive]);
  const handleApprove = useCallback(async () => {
    if (await onApprove()) setDismissedPreviewId(serverPreviewPart?.id ?? null);
  }, [onApprove, serverPreviewPart]);
  const dismissPreview = useCallback(() => {
    if (serverPreviewPart?.id) setDismissedPreviewId(serverPreviewPart.id);
    onDismissPreview();
  }, [onDismissPreview, serverPreviewPart]);
  const busy = status === "submitted" || status === "streaming";
  const handlePreview = useCallback(async () => {
    // The preview card lives in the Concierge feed; switch tabs before requesting it
    // so a preview initiated from Browse kitchens is never hidden.
    setWorkspaceTab("concierge");
    await onPreview();
  }, [onPreview]);

  useEffect(() => {
    const el = feedRef.current;
    if (!el || !isNearBottomRef.current) return;
    // The welcome state is a designed landing surface, not a conversation
    // history. Scrolling it to the bottom on mount hides its headline and
    // suggestion chips on first load. Only auto-scroll once chat content or
    // another actionable state exists.
    if (messages.length === 0 && !shownPreview && !recentOrder && !chatError && !busy) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: reduceMotion ? "auto" : "smooth"
    });
  }, [messages, shownPreview, recentOrder, chatError, busy, reduceMotion]);

  async function sendPrompt(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy || submittingRef.current) return;
    submittingRef.current = true;
    setInput("");
    try {
      await sendMessage({ text: trimmed });
    } finally {
      submittingRef.current = false;
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendPrompt(input);
  }

  return (
    <div className="tw-genie-workspace grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <section className="tw-chat-panel card flex flex-col overflow-hidden">
        <div className="tw-genie-panel-head flex items-center justify-between border-b border-[var(--tw-line)] px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-[var(--tw-espresso)] text-xl text-[var(--tw-saffron)]" aria-hidden="true">✳</span>
            <div><h2 className="display-font text-2xl">Genie</h2><p className="text-[11px] text-[var(--tw-muted)]">Your personal food concierge</p></div>
          </div>
          <div className="tw-header-controls flex flex-wrap items-center justify-end gap-2">
            <div className="inline-flex rounded-full border border-[var(--tw-line)] bg-[var(--tw-cream)] p-1" role="group" aria-label="Genie workspace">
              <button type="button" aria-pressed={workspaceTab === "concierge"} onClick={() => setWorkspaceTab("concierge")} className={`min-h-9 rounded-full px-3 text-[11px] font-bold transition-colors ${workspaceTab === "concierge" ? "bg-[var(--tw-espresso)] text-[var(--tw-paper)] shadow-sm" : "text-[var(--tw-muted)] hover:text-[var(--tw-espresso)]"}`}>Concierge</button>
              <button type="button" aria-pressed={workspaceTab === "discover"} onClick={() => setWorkspaceTab("discover")} className={`min-h-9 rounded-full px-3 text-[11px] font-bold transition-colors ${workspaceTab === "discover" ? "bg-[var(--tw-espresso)] text-[var(--tw-paper)] shadow-sm" : "text-[var(--tw-muted)] hover:text-[var(--tw-espresso)]"}`}>Browse kitchens</button>
            </div>
            <LanguageSelector /><ConstraintChip tone="green">Rules active</ConstraintChip><ConstraintChip>Live tools</ConstraintChip>
          </div>
        </div>

        {workspaceTab === "discover" ? (
          <DiscoveryPanel />
        ) : (
        <>
        <div
          ref={feedRef}
          onScroll={(event) => {
            const el = event.currentTarget;
            isNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
          }}
          className="tw-conversation-feed flex-1 space-y-4 overflow-y-auto p-5 sm:p-6"
        >
          {messages.length === 0 && (
            <div className="tw-empty-state grid content-center gap-8 py-5">
              <div>
                <p className="eyebrow text-[var(--tw-action)]">Your table · 01 / 06</p>
                <h2 className="display-font mt-4">A craving, a constraint, a mood — start there.</h2>
                <p className="mt-4 max-w-xl text-sm leading-7 text-[var(--tw-muted)]">Tell Genie what sounds good. Your diet, allergens and budget travel with the request, and every order stays yours to approve.</p>
                <div className="mt-7 flex flex-wrap gap-2">
                  {["Something spicy under ₹300", "Jain lunch, not too spicy", "A quick dinner for one"].map((value) => (
                    <button type="button" key={value} disabled={busy} onClick={() => void sendPrompt(value)} className="tw-suggestion-button min-h-11 rounded-full border border-[var(--tw-line)] bg-white/85 px-4 py-3 text-xs font-semibold shadow-sm hover:border-[var(--tw-action)] disabled:opacity-50">{value} <span aria-hidden>↗</span></button>
                  ))}
                </div>
                <div className="mt-8 flex flex-wrap gap-2"><ConstraintChip tone="green">Rules stay active</ConstraintChip><ConstraintChip tone="amber">No silent substitutions</ConstraintChip><ConstraintChip>Nothing placed without your yes</ConstraintChip></div>
              </div>
              <div className="tw-empty-plate-card">
                <span className="tw-ambient-steam" style={{ left: "36%" }} aria-hidden="true" />
                <span className="tw-ambient-steam" style={{ left: "50%", animationDelay: "-1.7s" }} aria-hidden="true" />
                <span className="tw-ambient-steam" style={{ left: "64%", animationDelay: "-3s" }} aria-hidden="true" />
                <div className="tw-empty-plate" aria-hidden="true" />
                <div className="absolute bottom-5 left-5 right-5 flex items-center justify-between text-[10px] text-[var(--tw-muted)]"><span>Cooked around your rules</span><span className="font-bold tracking-widest text-[var(--tw-action)]">✳ GENIE</span></div>
              </div>
            </div>
          )}

          {messages.map((message) => (
            <div key={message.id} className="space-y-2">
              {message.parts.map((part, index) => {
                const item = part as ChatPart;
                if (item.type === "text" && item.text) {
                  return <ChatMessage key={index} role={message.role === "user" ? "user" : "assistant"} text={item.text} />;
                }
                if (item.type === "data-server-guardrail" && item.data?.message) {
                  return <ChatMessage key={index} role="assistant" text={item.data.message} />;
                }
                if (item.type.startsWith("tool-")) {
                  const hasError = item.state === "output-error" || Boolean(item.output && typeof item.output === "object" && "error" in item.output);
                  const done = item.state === "output-available" && !hasError;
                  const label = item.toolName ?? item.type.replace("tool-", "");
                  return <ToolTrace key={index} label={label.replaceAll("_", " ")} status={hasError ? "error" : done ? "complete" : "running"} />;
                }
                return null;
              })}
            </div>
          ))}

          {busy && <ToolTrace label="Genie is thinking…" status="running" />}
          {chatError && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--tw-tomato)]/25 bg-[var(--tw-tomato)]/10 p-3 text-xs text-[var(--tw-tomato)]">
              <span>{chatError.message || "Genie hit an error while responding."}</span>
              <Button type="button" tone="outline" className="px-3 py-1.5 text-xs" onClick={() => void regenerate()}>
                Retry
              </Button>
            </div>
          )}
          {previewError && <p role="alert" className="rounded-xl bg-[var(--tw-tomato)]/10 p-3 text-xs text-[var(--tw-tomato)]">{previewError}</p>}
          {notice && <p role="status" className="rounded-xl bg-[var(--tw-basil)]/10 p-3 text-xs font-semibold text-[var(--tw-basil)]">{notice}</p>}
          {recentOrder && <PlacedOrderCard key={recentOrder.order_id} order={recentOrder} />}

          {shownPreview && (
            <div className="rounded-2xl border border-[var(--tw-action)]/30 bg-[var(--tw-cream)] p-4">
              <div className="flex items-center justify-between">
                <p className="eyebrow text-[var(--tw-action)]">Order preview</p>
                <button type="button" onClick={dismissPreview} className="inline-flex min-h-11 items-center rounded-full px-3 text-xs text-[var(--tw-muted)] transition-colors hover:bg-[var(--tw-cream-2)] hover:text-[var(--tw-espresso)]">Dismiss</button>
              </div>
              <h3 className="display-font mt-1 text-2xl">{shownPreview.restaurant.name}</h3>
              <div className="mt-3 space-y-2">
                {shownPreview.items.map((item, index) => (
                  <div key={index} className="flex justify-between text-xs"><span>{item.quantity} × {item.name}</span><strong>₹{item.quantity * item.unit_price}</strong></div>
                ))}
              </div>
              <div className="mt-3 flex items-end justify-between border-t border-[var(--tw-line)] pt-3">
                <div><p className="text-[11px] text-[var(--tw-muted)]">Estimated arrival</p><p className="text-sm font-bold">{shownPreview.eta_minutes} minutes</p></div>
                <strong className="display-font text-3xl">₹{shownPreview.total}</strong>
              </div>
              {shownPreview.acknowledgements_required.length > 0 && (
                <p className="mt-3 rounded-xl bg-[var(--tw-action)]/10 p-3 text-xs font-semibold text-[var(--tw-action-hover)]">
                  This order needs an additional acknowledgement: {shownPreview.acknowledgements_required.join(", ")}.
                </p>
              )}
              {reconfirm && <p className="mt-3 rounded-xl bg-[var(--tw-action)]/10 p-3 text-xs font-semibold text-[var(--tw-action-hover)]">The server has recorded the first acknowledgement request. Confirm once more to place the order.</p>}
              <Button data-testid="confirm-order" motionEnabled={false} className="mt-4 w-full" tone="accent" onClick={handleApprove} disabled={confirming}>
                {confirming ? "Confirming…" : reconfirm ? "Yes, place this order" : "Yes, place order"} <span aria-hidden>→</span>
              </Button>
            </div>
          )}
        </div>

        <form onSubmit={submit} className="tw-chat-composer border-t border-[var(--tw-line)] bg-white/70 p-4 sm:p-5">
          <div className="mb-2.5 flex items-center gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Quick discovery filters">
            {[
              { label: "Veg", prompt: "Show me vegetarian options under ₹350." },
              { label: "Jain", prompt: "Show me Jain-friendly dishes nearby." },
              { label: "Under ₹300", prompt: "Find satisfying meals under ₹300." },
              { label: "Spicy", prompt: "Find something spicy for dinner." },
              { label: "Quick", prompt: "Find the fastest options under 25 minutes." }
            ].map((chip) => (
              <button
                key={chip.label}
                type="button"
                disabled={busy}
                onClick={() => void sendPrompt(chip.prompt)}
                className="shrink-0 rounded-full border border-[var(--tw-line)] bg-[var(--tw-cream)] px-3 py-1 text-[11px] font-semibold text-[var(--tw-cocoa)] transition-colors hover:border-[var(--tw-action)] hover:text-[var(--tw-espresso)] disabled:opacity-50"
              >
                {chip.label}
              </button>
            ))}
          </div>
          <div className="flex items-end gap-2 rounded-[20px] border border-[var(--tw-line)] bg-white p-2 focus-within:border-[var(--tw-action)]">
            <textarea aria-label="Ask Genie what to eat" value={input} onChange={(event) => setInput(event.target.value)} rows={1} placeholder="Tell Genie what you're craving…" className="max-h-32 min-h-12 flex-1 resize-y bg-transparent px-3 py-3 text-sm outline-none" onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void sendPrompt(input);
              }
            }} />
            {busy ? (
              <Button type="button" tone="dark" onClick={() => stop()} className="mb-1 px-4 py-3">Stop</Button>
            ) : (
              <Button type="submit" tone="saffron" disabled={!input.trim()} className="mb-1 px-4 py-3">Send ↑</Button>
            )}
          </div>
          <p className="mt-2 text-center text-[10px] text-[var(--tw-muted)]">Genie checks every dish against your saved food rules. You approve every order.</p>
        </form>
        </>
        )}
      </section>

      <div className="xl:sticky xl:top-5 xl:h-[calc(100vh-40px)]">
        <CartPanel refreshSignal={refreshKey} onPreview={handlePreview} previewing={previewing} />
      </div>
    </div>
  );
}
