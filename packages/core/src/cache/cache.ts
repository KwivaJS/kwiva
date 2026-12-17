// Cache — tag-aware, TTL, single-flight stampede protection (ADR-0019).
//
// Query-result caching for route-rule handling, model writes and app code.
// Values live inside an instance-owned StoreDriver; tags are backed by one
// index entry per tag (see ./tags). Each Cache has its own singleflight map,
// so two instances in one process never share state.

import { afterResponse, hasAfterResponseScope } from "../async";
import { currentTenant, tenantKeyToken } from "../context/tenant-als";
import { createLogger } from "../logger/logger";
import { createStore, disconnectStore } from "../store/driver";
import type { StoreDriver } from "../store/store-contract";
import type { CacheConfig } from "../store/types";
import { DEFAULT_CACHE_CONFIG } from "../store/types";
import { createLock } from "./lock";
import type { Lock, LockOptions } from "./lock";
import { TagIndex } from "./tags";

export interface CacheSetOptions {
  /** Milliseconds; `0` = no expiry; omitted = config.defaultTtl. */
  ttl?: number;
  /** Tags recorded for `invalidateTags()`. */
  tags?: string[];
}

export interface CacheWrapOptions extends CacheSetOptions {
  /** Serve the stale entry and refresh in the background. */
  swr?: boolean;
}

function resolveTtl(
  ttl: number | undefined,
  defaultTtl: number
): number | undefined {
  const effective = ttl ?? defaultTtl;
  return effective <= 0 ? undefined : effective;
}

function resolveExpiresAt(
  ttl: number | undefined,
  defaultTtl: number
): number | undefined {
  const effective = resolveTtl(ttl, defaultTtl);
  return effective === undefined ? undefined : Date.now() + effective;
}

/** SWR payload: logical expiry lives inside the value, hard TTL on the entry. */
interface SwrEnvelope {
  __kwivaSwr: 1;
  staleAt: number;
  value: unknown;
}

function isSwrEnvelope(value: unknown): value is SwrEnvelope {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { __kwivaSwr?: unknown }).__kwivaSwr === 1 &&
    typeof (value as { staleAt?: unknown }).staleAt === "number"
  );
}

export class Cache {
  private readonly config: {
    driver: string;
    prefix: string;
    tenant?: string;
    defaultTtl: number;
    tags: boolean;
    fileDir: string;
    swrGraceMs: number;
    url?: string;
    waitUntil?: (task: Promise<unknown>) => void;
  };
  private readonly index: TagIndex;
  private readonly inflight = new Map<string, Promise<unknown>>();

  constructor(
    readonly driver: StoreDriver,
    config: CacheConfig = {}
  ) {
    this.config = {
      driver: config.driver ?? DEFAULT_CACHE_CONFIG.driver,
      prefix: config.prefix ?? DEFAULT_CACHE_CONFIG.prefix,
      defaultTtl: config.defaultTtl ?? DEFAULT_CACHE_CONFIG.defaultTtl,
      tags: config.tags ?? DEFAULT_CACHE_CONFIG.tags,
      fileDir: config.file?.dir ?? DEFAULT_CACHE_CONFIG.file.dir,
      swrGraceMs: config.swrGraceMs ?? DEFAULT_CACHE_CONFIG.swrGraceMs,
      ...(config.tenant === undefined ? {} : { tenant: config.tenant }),
      ...(config.url === undefined ? {} : { url: config.url }),
      ...(config.waitUntil === undefined
        ? {}
        : { waitUntil: config.waitUntil }),
    };
    this.index = new TagIndex(driver, (tag) => this.tagKey(tag));
  }

  async get(key: string): Promise<unknown | undefined> {
    const entry = await this.driver.get(this.qualify(key));
    if (entry === undefined) return undefined;
    const value = entry.value;
    if (isSwrEnvelope(value)) {
      // Stale values are reserved for wrap(); get() honours the logical TTL.
      return value.staleAt > Date.now() ? value.value : undefined;
    }
    return value;
  }

  async set(
    key: string,
    value: unknown,
    opts?: CacheSetOptions
  ): Promise<void> {
    await this.storeValue(key, value, opts, false);
  }

  private async storeValue(
    key: string,
    value: unknown,
    opts: CacheSetOptions | undefined,
    swr: boolean
  ): Promise<void> {
    const qualified = this.qualify(key);
    const logicalExpiresAt = resolveExpiresAt(
      opts?.ttl,
      this.config.defaultTtl
    );
    const payload =
      swr && logicalExpiresAt !== undefined
        ? ({
            __kwivaSwr: 1,
            staleAt: logicalExpiresAt,
            value,
          } satisfies SwrEnvelope)
        : value;
    const hardExpiresAt =
      logicalExpiresAt === undefined
        ? undefined
        : logicalExpiresAt + (swr ? this.config.swrGraceMs : 0);
    await this.driver.set(qualified, payload, hardExpiresAt);
    if (this.config.tags && opts?.tags?.length) {
      await this.index.add(qualified, opts.tags, hardExpiresAt);
    }
  }

  async delete(key: string): Promise<void> {
    await this.driver.delete(this.qualify(key));
  }

  /**
   * Lease lock in this cache's tenant-qualified key space (ADR-0019 D8).
   * `acquire` rejects drivers without atomic primitives with a CAPABILITY
   * error; it never falls back to a process-local pretend lock.
   */
  lock(key: string, options: LockOptions = {}): Lock {
    return createLock(this.driver, {
      key: this.lockKey(key, "cache-lock"),
      fencingKey: this.lockKey(key, "cache-lock-fencing"),
      ttl: options.ttl ?? this.config.defaultTtl,
      ...(options.owner === undefined ? {} : { owner: options.owner }),
    });
  }

  async wrap(
    key: string,
    factory: () => unknown | Promise<unknown>,
    opts?: CacheWrapOptions
  ): Promise<unknown> {
    const qualified = this.qualify(key);
    const pending = this.inflight.get(qualified);
    if (pending !== undefined) return pending;

    const entry = await this.driver.get(qualified);
    if (entry !== undefined) {
      const cached = entry.value;
      if (isSwrEnvelope(cached)) {
        if (cached.staleAt > Date.now()) return cached.value;
        if (opts?.swr === true)
          return this.refreshStale(qualified, key, factory, opts, cached.value);
      } else if (
        entry.expiresAt === undefined ||
        entry.expiresAt > Date.now()
      ) {
        return cached;
      }
    }
    return this.rebuild(qualified, key, factory, opts);
  }

  private refreshStale(
    qualified: string,
    key: string,
    factory: () => unknown | Promise<unknown>,
    opts: CacheWrapOptions,
    stale: unknown
  ): Promise<unknown> | unknown {
    const refresh = this.rebuild(qualified, key, factory, opts).catch(
      (error: unknown) => {
        createLogger().error("cache swr refresh failed", {
          key,
          cause: error instanceof Error ? error.message : String(error),
        });
      }
    );
    const schedule = this.config.waitUntil;
    if (schedule !== undefined) {
      schedule(refresh);
      return stale;
    }
    if (hasAfterResponseScope()) {
      afterResponse(() => refresh.then(() => undefined));
      return stale;
    }
    return refresh;
  }

  /** Laravel-style alias of `wrap()`. */
  async remember(
    key: string,
    factory: () => unknown | Promise<unknown>,
    opts?: CacheWrapOptions
  ): Promise<unknown> {
    return this.wrap(key, factory, opts);
  }

  /** Purge every tagged key; returns how many live keys were deleted. */
  async invalidateTags(tags: string[]): Promise<number> {
    if (!this.config.tags) return 0;
    return this.index.invalidate(tags);
  }

  private async rebuild(
    qualified: string,
    key: string,
    factory: () => unknown | Promise<unknown>,
    opts?: CacheWrapOptions
  ): Promise<unknown> {
    const pending = this.inflight.get(qualified);
    if (pending !== undefined) return pending;
    const p = (async () => {
      const value = await factory();
      await this.storeValue(key, value, opts, opts?.swr === true);
      return value;
    })();
    this.inflight.set(qualified, p);
    try {
      return await p;
    } finally {
      this.inflight.delete(qualified);
    }
  }

  private tenantToken(): string | undefined {
    if (this.config.tenant !== undefined) {
      return tenantKeyToken(this.config.tenant);
    }
    const tenant = currentTenant();
    return tenant === undefined ? undefined : tenantKeyToken(tenant.tenantId);
  }

  private qualify(key: string): string {
    const parts = [this.config.prefix];
    const tenant = this.tenantToken();
    if (tenant !== undefined) parts.push(tenant);
    parts.push("cache", key);
    return parts.join(":");
  }

  private tagKey(tag: string): string {
    const parts = [this.config.prefix];
    const tenant = this.tenantToken();
    if (tenant !== undefined) parts.push(tenant);
    parts.push("cache", "tags", tag);
    return parts.join(":");
  }

  /**
   * Locks share the cache's prefix and tenant token but use sibling segments:
   * a cache payload key can be any string, so nesting under `cache:` would
   * let a key named `locks:x` shadow lock `x`.
   */
  private lockKey(
    key: string,
    segment: "cache-lock" | "cache-lock-fencing"
  ): string {
    const parts = [this.config.prefix];
    const tenant = this.tenantToken();
    if (tenant !== undefined) parts.push(tenant);
    parts.push(segment, key);
    return parts.join(":");
  }
}

/** Build an independent Cache (and its driver) from a config section. */
export function createCache(config: CacheConfig = {}): Cache {
  return new Cache(createStore(config, "cache"), config);
}

let defaultCache: Cache | undefined;
let cacheStore: StoreDriver | undefined;

/** Build a Cache from `src/config/cache.ts` (called by the app kernel). */
export function initCache(config: CacheConfig = {}): Cache {
  disconnectStore(cacheStore);
  const cache = createCache(config);
  cacheStore = cache.driver;
  defaultCache = cache;
  return cache;
}

/**
 * The process cache, initialized on first call if the app kernel did not.
 * @deprecated Prefer an app-owned instance (`createCache` / `app.cache`).
 */
export function getCache(): Cache {
  if (defaultCache === undefined) initCache();
  return defaultCache!;
}

/** Reset the ambient instance (tests only). */
export function resetCache(): void {
  disconnectStore(cacheStore);
  cacheStore = undefined;
  defaultCache = undefined;
}
