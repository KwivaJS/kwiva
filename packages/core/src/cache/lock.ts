// Cache locks — leases over the StoreDriver's atomic primitives (ADR-0019).
//
// A lock is a lease, not a mutex fairy: acquire writes a unique lease value
// with set-if-absent, extend refreshes the expiry only while that value is
// still stored, and release deletes only that value. A driver without the
// atomic primitives is rejected, never silently downgraded to a process-local
// lock. Fencing tokens are monotonic only when the driver has atomic
// increment; otherwise the owner token is returned and `monotonic` is false.

import { KwivaError, ValidationError } from "../errors";
import type { StoreDriver } from "../store/store-contract";

/** Token a resource server can compare to reject a stale holder. */
export type FencingToken = number | string;

export interface LockOptions {
  /** Lease duration in milliseconds; defaults to the cache's default TTL. */
  ttl?: number;
  /** Holder identity; defaults to a random token per Lock. */
  owner?: string;
}

/** An acquired lease. Operations return `false` once the lease is lost. */
export interface LockHandle {
  /** Tenant-qualified lease key. */
  readonly key: string;
  readonly owner: string;
  /** Increases across holders only when `monotonic` is true. */
  readonly fencingToken: FencingToken;
  /** True when the driver's atomic increment guarantees a monotonic token. */
  readonly monotonic: boolean;
  /** Refresh the lease; false when this handle no longer holds it. */
  extend(ttl?: number): Promise<boolean>;
  /** Delete the lease only if this handle still holds it. */
  release(): Promise<boolean>;
}

/** A keyed lease factory returned by `cache.lock()`. */
export interface Lock {
  readonly key: string;
  readonly owner: string;
  /** Try for up to `waitMs` (default 0 = one attempt); undefined on timeout. */
  acquire(waitMs?: number): Promise<LockHandle | undefined>;
}

/** Internal lease configuration (tenant-qualified keys resolved by Cache). */
export interface LockConfig {
  /** Tenant-qualified lease key. */
  key: string;
  /** Tenant-qualified counter key backing monotonic fencing tokens. */
  fencingKey: string;
  /** Lease duration in ms (positive). */
  ttl: number;
  /** Holder identity; defaults to a random token. */
  owner?: string;
}

interface ResolvedLockConfig {
  key: string;
  fencingKey: string;
  ttl: number;
  owner: string;
}

interface LeaseState {
  key: string;
  owner: string;
  fencingToken: FencingToken;
  monotonic: boolean;
  /** Unique stored value: owner + fencing token + per-acquire nonce. */
  lease: string;
  ttl: number;
}

const MIN_POLL_MS = 10;
const MAX_POLL_MS = 100;
let ownerSequence = 0;
let nonceSequence = 0;

/** Per-Lock owner and per-acquire nonce: two leases never share a value. */
function createToken(prefix: string, sequence: number): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid !== undefined) return `${prefix}-${uuid}`;
  return `${prefix}-${Date.now().toString(36)}-${sequence}`;
}

function createOwner(): string {
  ownerSequence += 1;
  return createToken("owner", ownerSequence);
}

function createNonce(): string {
  nonceSequence += 1;
  return createToken("nonce", nonceSequence);
}

function assertTtl(ttl: number): void {
  if (!Number.isFinite(ttl) || ttl <= 0) {
    throw new ValidationError(
      `lock ttl must be a positive number of milliseconds (got ${String(ttl)})`
    );
  }
}

function capabilityError(
  operation: string,
  key: string,
  primitive: string
): KwivaError {
  return new KwivaError(
    "CAPABILITY",
    `cache lock "${key}" cannot ${operation}: the StoreDriver has no ${primitive}`,
    { fields: { key, operation, primitive } }
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Build a lease factory over `driver` (used by `Cache.lock`). */
export function createLock(driver: StoreDriver, config: LockConfig): Lock {
  assertTtl(config.ttl);
  return new StoreLock(driver, {
    key: config.key,
    fencingKey: config.fencingKey,
    ttl: config.ttl,
    owner: config.owner ?? createOwner(),
  });
}

class StoreLock implements Lock {
  constructor(
    private readonly driver: StoreDriver,
    private readonly config: ResolvedLockConfig
  ) {}

  get key(): string {
    return this.config.key;
  }

  get owner(): string {
    return this.config.owner;
  }

  async acquire(waitMs = 0): Promise<LockHandle | undefined> {
    const add = this.driver.add;
    if (add === undefined) {
      throw capabilityError("acquire", this.config.key, "atomic add()");
    }
    const deadline = Date.now() + Math.max(0, waitMs);
    let pollMs = MIN_POLL_MS;
    for (;;) {
      const fencingToken = await this.nextToken();
      const lease = JSON.stringify([
        this.config.owner,
        fencingToken,
        createNonce(),
      ]);
      const acquired = await add.call(
        this.driver,
        this.config.key,
        lease,
        Date.now() + this.config.ttl
      );
      if (acquired) {
        return new StoreLockHandle(this.driver, {
          key: this.config.key,
          owner: this.config.owner,
          fencingToken,
          monotonic: this.driver.increment !== undefined,
          lease,
          ttl: this.config.ttl,
        });
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) return undefined;
      await sleep(Math.min(pollMs, remaining));
      pollMs = Math.min(pollMs * 2, MAX_POLL_MS);
    }
  }

  /**
   * Claim the counter *before* the lease so a winner's token always exceeds
   * every earlier winner's; a losing attempt merely burns a number.
   */
  private async nextToken(): Promise<FencingToken> {
    const increment = this.driver.increment;
    if (increment === undefined) return this.config.owner;
    return increment.call(this.driver, this.config.fencingKey, 1);
  }
}

class StoreLockHandle implements LockHandle {
  private ttl: number;

  constructor(
    private readonly driver: StoreDriver,
    private readonly state: LeaseState
  ) {
    this.ttl = state.ttl;
  }

  get key(): string {
    return this.state.key;
  }

  get owner(): string {
    return this.state.owner;
  }

  get fencingToken(): FencingToken {
    return this.state.fencingToken;
  }

  get monotonic(): boolean {
    return this.state.monotonic;
  }

  async extend(ttl?: number): Promise<boolean> {
    const compareAndSet = this.driver.compareAndSet;
    if (compareAndSet === undefined) {
      throw capabilityError("extend", this.key, "compareAndSet()");
    }
    const nextTtl = ttl ?? this.ttl;
    assertTtl(nextTtl);
    const written = await compareAndSet.call(
      this.driver,
      this.state.key,
      this.state.lease,
      this.state.lease,
      Date.now() + nextTtl
    );
    if (written) this.ttl = nextTtl;
    return written;
  }

  async release(): Promise<boolean> {
    const compareAndDelete = this.driver.compareAndDelete;
    if (compareAndDelete === undefined) {
      throw capabilityError("release", this.key, "compareAndDelete()");
    }
    return compareAndDelete.call(this.driver, this.state.key, this.state.lease);
  }
}
