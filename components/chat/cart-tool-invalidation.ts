export type CartToolMessagePart = {
  type: string;
  id?: string;
  toolCallId?: string;
  toolName?: string;
  state?: string;
};

const CART_TOOL_NAMES = new Set([
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "cancel_order"
]);

/**
 * Return a stable key only after a cart-affecting tool has completed.
 * Dynamic tool parts appear first in input states; consuming those early
 * would revalidate an empty cart and suppress the later completed result.
 */
export function completedCartToolKey(part: CartToolMessagePart, messageId: string): string | null {
  const toolName = part.toolName
    ?? (part.type.startsWith("tool-") ? part.type.slice("tool-".length) : "");
  if (!CART_TOOL_NAMES.has(toolName) || part.state !== "output-available") return null;
  return part.id ?? part.toolCallId ?? `${messageId}:${toolName}:${part.type}`;
}
