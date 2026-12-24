export type PendingConfirmationState = {
  pendingConfirmationId: string;
  pendingRequiresHighValue: boolean;
};

export function buildPlaceOrderToolCall(
  conversation: PendingConfirmationState,
  confirmHighValue: boolean
) {
  return {
    name: "place_order" as const,
    arguments: {
      confirmation_id: conversation.pendingConfirmationId,
      confirm_high_value: conversation.pendingRequiresHighValue && confirmHighValue
    }
  };
}
