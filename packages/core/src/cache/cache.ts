// Cache — tag-aware, TTL, single-flight stampede protection (ADR-0019).
//
// Query-result caching for route-rule handling, model writes and app code.
// Values live inside the shared StoreDriver; tags are backed by one index
// entry per tag. One process-wide singleflight removes cache stampedes.

import { currentTenant, tenantKeyToken } from "../context/tenant-als";
import { deserializeValue, serializeValue } from "../store/encoding";
import { createStore } from "../store/driver";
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

export class Cache {
  private readonly config: {
    driver: string;
    prefix: string;
    defaultTtl: number;
    tags: boolean;
    fileDir: string;
    url?: string;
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
      ...(config.url === undefined ? {} : { url: config.url }),
    };
  }

  async get(key: string): Promise<unknown | undefined> {
    const entry = await this.driver.get(this.qualify(key));
    return entry === undefined ? undefined : deserializeValue(entry.value);
  }

  async set(
    key: string,
    value: unknown,
    opts?: CacheSetOptions
  ): Promise<void> {
    const qualified = this.qualify(key);
    const expiresAt = resolveExpiresAt(opts?.ttl, this.config.defaultTtl);
    await this.driver.set(qualified, serializeValue(value), expiresAt);
    if (this.config.tags && opts?.tags?.length) {
      await this.appendTagKeys(qualified, opts.tags);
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
    const now = Date.now();
    const expired = entry?.expiresAt !== undefined && entry.expiresAt <= now;
    if (entry !== undefined && !expired) {
      return deserializeValue(entry.value);
    }
    if (entry !== undefined && expired && opts?.swr === true) {
      // Serve stale and refresh out of band. The refresh may race with a
      // delete; last-writer-wins is acceptable for cache semantics.
      void this.rebuild(qualified, key, factory, opts);
      return deserializeValue(entry.value);
    }
    return this.rebuild(qualified, key, factory, opts);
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
      await this.set(key, value, opts);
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
    tags: string[]
  ): Promise<void> {
    for (const tag of tags) {
      const tagEntry = await this.driver.get(this.tagKey(tag));
      const record =
        tagEntry === undefined
          ? { keys: [] }
          : ((deserializeValue(tagEntry.value) as TagRecord | undefined) ?? {
              keys: [],
            });
      const keys = Array.isArray(record.keys) ? [...record.keys] : [];
      if (!keys.includes(qualifiedKey)) keys.push(qualifiedKey);
      await this.driver.set(
        this.tagKey(tag),
        serializeValue({ keys } satisfies TagRecord)
      );
    }
  }
}

let defaultCache: Cache | undefined;

/** Build a Cache from `src/config/cache.ts` (called by the app kernel). */
export function initCache(config: CacheConfig = {}): Cache {
  const driver = createStore(config, "cache");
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
  defaultCache = undefined;
}
