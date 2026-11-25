// Shared background-work contracts. Zero-dependency types consumed by jobs,
// events and mail so delayed work carries the same envelope and retry policy.

/** Retry policy as data (execution location is owned by each package). */
export interface RetryPolicy {
  /** Total attempts including the first. */
  readonly maxAttempts: number;
  /** Base delay in milliseconds. */
  readonly delayMs: number;
  readonly backoff: "fixed" | "exponential";
  /** Cap for computed delays. */
  readonly maxDelayMs?: number;
  /** Randomize the computed delay. */
  readonly jitter?: boolean;
}

/** Default retry policy for package seams. */
export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxAttempts: 3,
  delayMs: 1_000,
  backoff: "exponential",
  maxDelayMs: 30_000,
  jitter: true,
};

/** Compute one retry delay from a policy and a 1-based attempt number. */
export function retryDelay(
  policy: RetryPolicy,
  attempt: number,
  random: () => number = Math.random
): number {
  const ordinal = Math.max(0, attempt - 1);
  const raw =
    policy.backoff === "exponential"
      ? policy.delayMs * 2 ** ordinal
      : policy.delayMs;
  const capped = Math.min(policy.maxDelayMs ?? Number.POSITIVE_INFINITY, raw);
  return policy.jitter === true
    ? Math.round(capped * (0.5 + random() / 2))
    : capped;
}

/** A normalized unit of delayed/outbound work shared across packages. */
export interface OutboundMessage<T = unknown> {
  readonly id: string;
  readonly type: string;
  readonly payload: T;
  readonly occurredAt: number;
  readonly tenantId?: string;
  readonly correlationId?: string;
  readonly retry?: RetryPolicy;
}
