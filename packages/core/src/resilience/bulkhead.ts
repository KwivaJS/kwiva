// Bulkhead (ADR-0146): bounded concurrency plus a bounded FIFO wait queue.
//
// Process-local by design: a bulkhead isolates this process's share of a
// dependency (connection pool, worker slots), so a distributed variant would
// need a distributed semaphore rather than plain counters.

import { ValidationError } from "../errors";
import { BulkheadFullError } from "./errors";

/** Bulkhead configuration. */
export interface BulkheadOptions {
  /** Max calls running at once. */
  limit: number;
  /** Max calls waiting for a slot (default 0 = reject immediately). */
  queue?: number;
}

/** Live counters for metrics. */
export interface BulkheadStats {
  name: string;
  active: number;
  queued: number;
  limit: number;
  queueLimit: number;
  completed: number;
  rejected: number;
}

/** A named bounded-concurrency gate. */
export interface Bulkhead {
  readonly name: string;
  /** Run `fn` in a slot; queue when full; reject when the queue is full. */
  execute<T>(fn: () => T | Promise<T>): Promise<T>;
  stats(): BulkheadStats;
}

function positiveInteger(value: number, field: string): number {
  if (!Number.isInteger(value) || value < 1) {
    throw new ValidationError(
      `bulkhead \`${field}\` must be an integer >= 1 (got ${String(value)})`
    );
  }
  return value;
}

function nonNegativeInteger(value: number, field: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new ValidationError(
      `bulkhead \`${field}\` must be an integer >= 0 (got ${String(value)})`
    );
  }
  return value;
}

class BoundedBulkhead implements Bulkhead {
  private readonly limit: number;
  private readonly queueLimit: number;
  private active = 0;
  private readonly waiting: Array<() => void> = [];
  private completed = 0;
  private rejected = 0;

  constructor(
    readonly name: string,
    options: BulkheadOptions
  ) {
    this.limit = positiveInteger(options.limit, "limit");
    this.queueLimit = nonNegativeInteger(options.queue ?? 0, "queue");
  }

  async execute<T>(fn: () => T | Promise<T>): Promise<T> {
    await this.acquire();
    try {
      const value = await fn();
      this.completed += 1;
      return value;
    } finally {
      this.release();
    }
  }

  stats(): BulkheadStats {
    return {
      name: this.name,
      active: this.active,
      queued: this.waiting.length,
      limit: this.limit,
      queueLimit: this.queueLimit,
      completed: this.completed,
      rejected: this.rejected,
    };
  }

  private acquire(): Promise<void> {
    if (this.active < this.limit) {
      this.active += 1;
      return Promise.resolve();
    }
    if (this.waiting.length < this.queueLimit) {
      return new Promise<void>((resolve) => {
        this.waiting.push(resolve);
      });
    }
    this.rejected += 1;
    throw new BulkheadFullError(this.name, this.limit, this.queueLimit);
  }

  private release(): void {
    const next = this.waiting.shift();
    if (next !== undefined) {
      // Hand the slot over untouched: `active` already counts this waiter.
      next();
      return;
    }
    this.active -= 1;
  }
}

/** Create a named bulkhead with bounded concurrency and wait queue. */
export function bulkhead(name: string, options: BulkheadOptions): Bulkhead {
  return new BoundedBulkhead(name, options);
}
