export async function fetchCart<T>(): Promise<T> {
  const response = await fetch("/api/cart", { cache: "no-store" });
  if (!response.ok) throw new Error("Could not load cart.");
  return response.json() as Promise<T>;
}

export async function requestPreview<T>(): Promise<T> {
  const response = await fetch("/api/cart/preview", { method: "POST" });
  const body = await response.json() as T & { error?: { message?: string } };
  if (!response.ok) throw new Error(body.error?.message ?? "Could not preview order.");
  return body;
}

export async function submitStructuredConfirmation<T>(conversationId: string, confirmHighValue = false): Promise<T> {
  const response = await fetch("/api/chat/confirm", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ conversationId, confirmHighValue })
  });
  const body = await response.json() as T & { error?: { message?: string } };
  if (!response.ok) throw new Error(body.error?.message ?? "Order confirmation failed.");
  return body;
}
