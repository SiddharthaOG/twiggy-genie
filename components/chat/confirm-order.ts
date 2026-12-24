export type ConfirmationResponse = {
  status?: string;
  message?: string;
  result?: unknown;
  orderId?: string;
  error?: { code?: string; message?: string };
};

/**
 * Posts the confirmation action to the authenticated app route.
 * The server resolves the pending confirmation ID from the owned conversation
 * row and invokes place_order with it; the browser never supplies that ID.
 */
export async function requestOrderConfirmation(
  conversationId: string,
  confirmHighValue: boolean,
  fetcher: typeof fetch = fetch
): Promise<{ ok: boolean; body: ConfirmationResponse }> {
  const response = await fetcher("/api/chat/confirm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ conversationId, confirmHighValue })
  });
  const body = await response.json() as ConfirmationResponse;
  return { ok: response.ok, body };
}
