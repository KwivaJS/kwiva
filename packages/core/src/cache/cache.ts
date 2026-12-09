// Cache — tag-aware, TTL, single-flight stampede protection (ADR-0019).
//
// Query-result caching for route-rule handling, model writes and app code.
// Values live inside the shared StoreDriver; tags are backed by one index
// entry per tag. One process-wide singleflight removes cache stampedes.

import { afterResponse, hasAfterResponseScope } from "../async";
import { currentTenant, tenantKeyToken } from "../context/tenant-als";
import { createLogger } from "../logger/logger";
import { deserializeValue, serializeValue } from "../store/encoding";
import { createStore, disconnectStore } from "../store/driver";
import type { StoreDriver, CacheConfig } from "../store/types";
import { DEFAULT_CACHE_CONFIG } from "../store/types";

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

/** Tag record shape (small) from reads/writes. */
interface TagRecord {
  keys: string[];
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

/** `undefined` expiry means "never" and therefore wins over any timestamp. */
function laterExpiry(
  a: number | undefined,
  b: number | undefined
): number | undefined {
  if (a === undefined || b === undefined) return undefined;
  return Math.max(a, b);
}

export class Cache {
  private readonly config: {
    driver: string;
    prefix: string;
    defaultTtl: number;
    tags: boolean;
    fileDir: string;
    swrGraceMs: number;
    url?: string;
    waitUntil?: (task: Promise<unknown>) => void;
  };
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
      ...(config.url === undefined ? {} : { url: config.url }),
      ...(config.waitUntil === undefined
        ? {}
        : { waitUntil: config.waitUntil }),
    };
  }

  async get(key: string): Promise<unknown | undefined> {
    const entry = await this.driver.get(this.qualify(key));
    if (entry === undefined) return undefined;
    const value = deserializeValue(entry.value);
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
    await this.driver.set(qualified, serializeValue(payload), hardExpiresAt);
    if (this.config.tags && opts?.tags?.length) {
      await this.appendTagKeys(qualified, opts.tags, hardExpiresAt);
    }
  }

  async delete(key: string): Promise<void> {
    await this.driver.delete(this.qualify(key));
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
      const cached = deserializeValue(entry.value);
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

  /** Purge every tagged key; returns how many were deleted. */
  async invalidateTags(tags: string[]): Promise<number> {
    if (!this.config.tags) return 0;
    let deleted = 0;
    for (const tag of tags) {
      const tagEntry = await this.driver.get(this.tagKey(tag));
      if (tagEntry === undefined) continue;
      const record = deserializeValue(tagEntry.value) as TagRecord | undefined;
      const keys = Array.isArray(record?.keys) ? record.keys : [];
      for (const key of new Set(keys)) {
        await this.driver.delete(key);
        deleted += 1;
      }
      await this.driver.delete(this.tagKey(tag));
    }
    return deleted;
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

  private qualify(key: string): string {
    const parts = [this.config.prefix];
    const tenant = currentTenant();
    if (tenant !== undefined) parts.push(tenantKeyToken(tenant.tenantId));
    parts.push("cache", key);
    return parts.join(":");
  }

  private tagKey(tag: string): string {
    const parts = [this.config.prefix];
    const tenant = currentTenant();
    if (tenant !== undefined) parts.push(tenantKeyToken(tenant.tenantId));
    parts.push("cache", "tags", tag);
    return parts.join(":");
  }

  private async appendTagKeys(
    qualifiedKey: string,
    tags: string[],
    expiresAt: number | undefined
  ): Promise<void> {
    for (const tag of tags) {
      const key = this.tagKey(tag);
      const tagEntry = await this.driver.get(key);
      const record =
        tagEntry === undefined
          ? { keys: [] }
          : ((deserializeValue(tagEntry.value) as TagRecord | undefined) ?? {
              keys: [],
            });
      const keys = Array.isArray(record.keys) ? [...record.keys] : [];
      if (!keys.includes(qualifiedKey)) keys.push(qualifiedKey);
      await this.driver.set(
        key,
        serializeValue({ keys } satisfies TagRecord),
        laterExpiry(tagEntry?.expiresAt, expiresAt)
      );
    }
  }
}

let defaultCache: Cache | undefined;
let cacheStore: StoreDriver | undefined;

/** Build a Cache from `src/config/cache.ts` (called by the app kernel). */
export function initCache(config: CacheConfig = {}): Cache {
  disconnectStore(cacheStore);
  const driver = createStore(config, "cache");
  cacheStore = driver;
  defaultCache = new Cache(driver, config);
  return defaultCache;
}

/** The process cache, initialized on first call if the app kernel did not. */
export function getCache(): Cache {
  if (defaultCache === undefined) initCache();
  return defaultCache!;
}

/** Reset the singleton (tests only). */
export function resetCache(): void {
  disconnectStore(cacheStore);
  cacheStore = undefined;
  defaultCache = undefined;
}
