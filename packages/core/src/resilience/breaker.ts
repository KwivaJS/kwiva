// Circuit breaker (ADR-0146): closed -> open -> half-open -> closed.
//
// Process-local by default. `{ shared: "cache" }` persists the record through
// a cache's StoreDriver atomic primitives (best-effort coordination, see
// shared-state.ts); a driver without them is rejected with CAPABILITY.

import { getCache, type Cache } from "../cache";
import { ValidationError } from "../errors";
import { createLogger } from "../logger";
import { CircuitOpenError } from "./errors";
import {
  createSharedBreakerStore,
  type SharedBreakerStore,
} from "./shared-state";
import {
  admit,
  initialBreakerRecord,
  settle,
  type Admission,
  type BreakerRecord,
  type BreakerState,
} from "./state";

/** Time source; tests pin it. */
export type BreakerClock = () => number;

/** One observed transition, delivered to the metrics hook. */
export interface BreakerStateChange {
  name: string;
  from: BreakerState;
  to: BreakerState;
  at: number;
}

/** Breaker configuration. */
export interface CircuitBreakerOptions {
  /** Consecutive failures that trip closed -> open. */
  threshold: number;
  /** Cool-down in ms before an open breaker admits a half-open probe. */
  resetMs: number;
  /** Concurrent half-open probes allowed (default 1). */
  halfOpenLimit?: number;
  /** Persist breaker state through a cache instead of process memory. */
  shared?: "cache";
  /** Cache whose StoreDriver backs shared mode (defaults to `getCache()`). */
  cache?: Cache;
  /** Time source (tests pin it; default `Date.now`). */
  clock?: BreakerClock;
  /** Called after every observed state transition (metrics). */
  onStateChange?: (change: BreakerStateChange) => void;
}

/** Counters and state exposed for metrics. Shared mode reports local counters. */
export interface BreakerStats {
  name: string;
  state: BreakerState;
  consecutiveFailures: number;
  /** Epoch ms of the last trip, when open. */
  openedAt?: number;
  /** Epoch ms of the last observed transition. */
  lastTransitionAt?: number;
  /** Calls that actually ran (including probes). */
  calls: number;
  succeeded: number;
  failed: number;
  /** Calls failed fast without running. */
  rejected: number;
}

/** A named breaker: run work through it and inspect its state. */
export interface CircuitBreaker {
  readonly name: string;
  /** Last known state (in shared mode: as observed by this instance). */
  readonly state: BreakerState;
  /** Run `fn` when admitted; fail fast with `CircuitOpenError` otherwise. */
  execute<T>(fn: () => T | Promise<T>): Promise<T>;
  /** Force the breaker closed (state only; counters keep accumulating). */
  reset(): Promise<void>;
  stats(): BreakerStats;
}

function positiveInteger(value: number, field: string): number {
  if (!Number.isInteger(value) || value < 1) {
    throw new ValidationError(
      `circuit breaker \`${field}\` must be an integer >= 1 (got ${String(value)})`
    );
  }
  return value;
}

function positiveMs(value: number, field: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new ValidationError(
      `circuit breaker \`${field}\` must be a positive number of milliseconds (got ${String(value)})`
    );
  }
  return value;
}

class Breaker implements CircuitBreaker {
  private record: BreakerRecord = initialBreakerRecord();
  private readonly threshold: number;
  private readonly resetMs: number;
  private readonly halfOpenLimit: number;
  private readonly clock: BreakerClock;
  private readonly onStateChange:
    ((change: BreakerStateChange) => void) | undefined;
  private readonly shared: SharedBreakerStore | undefined;
  private readonly counters = {
    calls: 0,
    succeeded: 0,
    failed: 0,
    rejected: 0,
  };
  private lastTransitionAt: number | undefined;

  constructor(
    readonly name: string,
    options: CircuitBreakerOptions
  ) {
    this.threshold = positiveInteger(options.threshold, "threshold");
    this.resetMs = positiveMs(options.resetMs, "resetMs");
    this.halfOpenLimit = positiveInteger(
      options.halfOpenLimit ?? 1,
      "halfOpenLimit"
    );
    this.clock = options.clock ?? Date.now;
    this.onStateChange = options.onStateChange;
    this.shared =
      options.shared === "cache"
        ? createSharedBreakerStore((options.cache ?? getCache()).driver, name)
        : undefined;
  }

  get state(): BreakerState {
    return this.record.state;
  }

  async execute<T>(fn: () => T | Promise<T>): Promise<T> {
    return this.shared === undefined
      ? this.executeLocal(fn)
      : this.executeShared(fn);
  }

  async reset(): Promise<void> {
    const now = this.clock();
    if (this.shared !== undefined)
      await this.shared.write(initialBreakerRecord());
    this.commit(initialBreakerRecord(), now);
  }

  stats(): BreakerStats {
    return {
      name: this.name,
      state: this.record.state,
      consecutiveFailures: this.record.failures,
      ...(this.record.openedAt > 0 ? { openedAt: this.record.openedAt } : {}),
      ...(this.lastTransitionAt === undefined
        ? {}
        : { lastTransitionAt: this.lastTransitionAt }),
      calls: this.counters.calls,
      succeeded: this.counters.succeeded,
      failed: this.counters.failed,
      rejected: this.counters.rejected,
    };
  }

  private admitLocal(now: number): Admission {
    const admission = admit(this.record, now, this.resetMs, this.halfOpenLimit);
    this.commit(admission.record, now);
    return admission;
  }

  private async executeLocal<T>(fn: () => T | Promise<T>): Promise<T> {
    const admission = this.admitLocal(this.clock());
    if (!admission.admitted) {
      this.counters.rejected += 1;
      throw new CircuitOpenError(this.name);
    }
    this.counters.calls += 1;
    try {
      const value = await fn();
      this.counters.succeeded += 1;
      const settledAt = this.clock();
      this.commit(
        settle(this.record, admission, true, settledAt, this.threshold),
        settledAt
      );
      return value;
    } catch (error) {
      this.counters.failed += 1;
      const settledAt = this.clock();
      this.commit(
        settle(this.record, admission, false, settledAt, this.threshold),
        settledAt
      );
      throw error;
    }
  }

  private async admitShared(now: number): Promise<Admission> {
    const shared = this.shared;
    if (shared === undefined) throw new Error("shared breaker store missing");
    let admission: Admission | undefined;
    const record = await shared.mutate((current) => {
      admission = admit(current, now, this.resetMs, this.halfOpenLimit);
      return admission.record;
    });
    this.commit(record, now);
    return admission ?? { admitted: false, probe: false, record };
  }

  private async settleShared(admission: Admission, ok: boolean): Promise<void> {
    const shared = this.shared;
    if (shared === undefined) return;
    const now = this.clock();
    try {
      const record = await shared.mutate((current) =>
        settle(current, admission, ok, now, this.threshold)
      );
      this.commit(record, now);
    } catch (error) {
      // The call already happened: report the bookkeeping failure, keep its
      // outcome. Shared mode is best-effort by contract.
      createLogger().warn("circuit breaker shared state update failed", {
        breaker: this.name,
        cause: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private async executeShared<T>(fn: () => T | Promise<T>): Promise<T> {
    const admission = await this.admitShared(this.clock());
    if (!admission.admitted) {
      this.counters.rejected += 1;
      throw new CircuitOpenError(this.name);
    }
    this.counters.calls += 1;
    try {
      const value = await fn();
      this.counters.succeeded += 1;
      await this.settleShared(admission, true);
      return value;
    } catch (error) {
      this.counters.failed += 1;
      await this.settleShared(admission, false);
      throw error;
    }
  }

  private commit(next: BreakerRecord, at: number): void {
    const previous = this.record.state;
    this.record = next;
    if (previous === next.state) return;
    this.lastTransitionAt = at;
    this.onStateChange?.({
      name: this.name,
      from: previous,
      to: next.state,
      at,
    });
  }
}

/** Create a named circuit breaker (process-local unless `shared: "cache"`). */
export function circuitBreaker(
  name: string,
  options: CircuitBreakerOptions
): CircuitBreaker {
  return new Breaker(name, options);
}
