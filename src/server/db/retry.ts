const TRANSIENT_CONNECTION_CODES = new Set([
  "EACCES", "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EPIPE",
  "08000", "08003", "08006", "57P01", "CONNECT_TIMEOUT"
]);

function hasTransientConnectionError(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== "object" || depth > 4) return false;
  const value = error as { code?: unknown; cause?: unknown };
  if (typeof value.code === "string" && TRANSIENT_CONNECTION_CODES.has(value.code)) return true;
  return value.cause ? hasTransientConnectionError(value.cause, depth + 1) : false;
}

/** Retry only read-only database work. Never retry mutations or order transactions. */
export async function withDbConnectionRetry<T>(
  operation: () => Promise<T>,
  maxAttempts = 3
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= maxAttempts || !hasTransientConnectionError(error)) throw error;
      await new Promise(resolve => setTimeout(resolve, 100 * (2 ** (attempt - 1))));
    }
  }
}
