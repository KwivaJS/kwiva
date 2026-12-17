// Resilience errors (ADR-0146). Both overloads map to RATE_LIMITED: the
// taxonomy has no generic "unavailable" code, and 429 is the existing signal
// that tells a caller to back off and retry later.

import { KwivaError, type KwivaErrorOptions } from "../errors";

/** Thrown when a circuit breaker is open (or half-open at its probe limit). */
export class CircuitOpenError extends KwivaError {
  constructor(name: string, options: KwivaErrorOptions = {}) {
    super("RATE_LIMITED", `circuit breaker "${name}" is open`, {
      ...options,
      fields: { breaker: name, ...options.fields },
    });
    this.name = "CircuitOpenError";
  }
}

/** Thrown when a bulkhead's running slots and wait queue are both full. */
export class BulkheadFullError extends KwivaError {
  constructor(
    name: string,
    limit: number,
    queue: number,
    options: KwivaErrorOptions = {}
  ) {
    super(
      "RATE_LIMITED",
      `bulkhead "${name}" is full (${limit} running, ${queue} queued)`,
      {
        ...options,
        fields: { bulkhead: name, limit, queue, ...options.fields },
      }
    );
    this.name = "BulkheadFullError";
  }
}
