export type CartPatchPayload =
  | { dish_id: string; mode: "remove" }
  | { dish_id: string; quantity: number; mode: "set" };

/**
 * Matches app/api/cart/route.ts Zod schema:
 * quantity is only valid in [1..20] and must be omitted for mode="remove".
 */
export function buildCartPatchPayload(dishId: string, targetQty: number): CartPatchPayload {
  if (targetQty < 1) {
    return { dish_id: dishId, mode: "remove" };
  }
  return {
    dish_id: dishId,
    quantity: Math.min(20, Math.floor(targetQty)),
    mode: "set"
  };
}

export type CartResponseTracker = {
  startRead: () => number;
  startMutation: () => number;
  shouldApplyRead: (requestId: number) => boolean;
  shouldApplyMutation: (requestId: number) => boolean;
  // Kept for backwards compatibility with existing callers
  startRequest: () => number;
  shouldApply: (requestId: number) => boolean;
  getLatestMutationSeq: () => number;
  reset: () => void;
};

/**
 * Tracks read and mutation generations from the moment requests START.
 * - Any GET started before the latest issued mutation is stale even while that PATCH is still pending.
 * - Older or duplicate responses can never overwrite newer applied state.
 */
export function createCartResponseTracker(): CartResponseTracker {
  let latestIssued = 0;
  let latestApplied = 0;
  let latestMutationIssued = 0;

  return {
    startRead() {
      latestIssued += 1;
      return latestIssued;
    },
    startMutation() {
      latestIssued += 1;
      latestMutationIssued = latestIssued;
      return latestIssued;
    },
    shouldApplyRead(requestId: number) {
      if (requestId < latestMutationIssued) return false;
      if (requestId <= latestApplied) return false;
      latestApplied = requestId;
      return true;
    },
    shouldApplyMutation(requestId: number) {
      if (requestId <= latestApplied) return false;
      if (requestId < latestMutationIssued) return false;
      latestApplied = requestId;
      return true;
    },
    startRequest() {
      latestIssued += 1;
      return latestIssued;
    },
    shouldApply(requestId: number) {
      if (requestId < latestMutationIssued) return false;
      if (requestId <= latestApplied) return false;
      latestApplied = requestId;
      return true;
    },
    getLatestMutationSeq() {
      return latestMutationIssued;
    },
    reset() {
      latestIssued = 0;
      latestApplied = 0;
      latestMutationIssued = 0;
    }
  };
}

export type CartErrorState = {
  message: string;
  source: "read" | "mutation" | null;
};

export const EMPTY_CART_ERROR: CartErrorState = { message: "", source: null };

export function nextCartErrorOnReadStart(current: CartErrorState): CartErrorState {
  // Never let a background GET refresh wipe an unresolved mutation failure.
  if (current.source === "mutation" && current.message) return current;
  return EMPTY_CART_ERROR;
}

export function nextCartErrorOnReadSuccess(current: CartErrorState): CartErrorState {
  if (current.source === "mutation" && current.message) return current;
  return EMPTY_CART_ERROR;
}

/**
 * Serializes async mutation tasks so rapid quantity updates execute strictly in order.
 */
export function createSerialQueue() {
  let chain: Promise<void> = Promise.resolve();
  return {
    enqueue<T>(task: () => Promise<T>): Promise<T> {
      const next = chain.then(task, task);
      chain = next.then(
        () => undefined,
        () => undefined
      );
      return next;
    }
  };
}
