export type CartResponseTracker = {
  startRequest: () => number;
  shouldApply: (requestId: number) => boolean;
  reset: () => void;
};

/**
 * Ensures older, slower cart responses can never overwrite newer state.
 */
export function createCartResponseTracker(): CartResponseTracker {
  let latestIssued = 0;
  let latestApplied = 0;
  return {
    startRequest() {
      latestIssued += 1;
      return latestIssued;
    },
    shouldApply(requestId: number) {
      if (requestId <= latestApplied) return false;
      latestApplied = requestId;
      return true;
    },
    reset() {
      latestIssued = 0;
      latestApplied = 0;
    }
  };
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
