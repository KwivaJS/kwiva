// KV — raw key-value store without tags (ADR-0019).
//
// Minimal durable partition for queues, session caches and ephemeral locks.
// No tag index, no canonical `cache` semantics — callers use kv when
// invalidation tags are meaningless.

import { currentTenant, tenantKeyToken } from "../context/tenant-als";
import { deserializeValue, serializeValue } from "../store/encoding";
import { createStore, disconnectStore } from "../store/driver";
import type { StoreDriver, KvConfig } from "../store/types";
import { DEFAULT_KV_CONFIG } from "../store/types";

export interface KvSetOptions {
  /** Milliseconds; `0` = no expiry; omitted = config.defaultTtl. */
  ttl?: number;
}

function resolveExpiresAt(
  ttl: number | undefined,
  defaultTtl: number
): number | undefined {
  const effective = ttl ?? defaultTtl;
  return effective <= 0 ? undefined : Date.now() + effective;
}

export class Kv {
  private readonly config: {
    driver: string;
    namespace: string;
    defaultTtl: number;
    fileDir: string;
    url?: string;
  };

  constructor(
    readonly driver: StoreDriver,
    config: KvConfig = {}
  ) {
    this.config = {
      driver: config.driver ?? DEFAULT_KV_CONFIG.driver,
      namespace: config.namespace ?? DEFAULT_KV_CONFIG.namespace,
      defaultTtl: config.defaultTtl ?? DEFAULT_KV_CONFIG.defaultTtl,
      fileDir: config.file?.dir ?? DEFAULT_KV_CONFIG.file.dir,
      ...(config.url === undefined ? {} : { url: config.url }),
    };
  }

  /** Read `key`; `undefined` on miss or expiry. */
  async get(key: string): Promise<unknown | undefined> {
    const entry = await this.driver.get(this.qualify(key));
    return entry === undefined ? undefined : deserializeValue(entry.value);
  }

  /** Write `key`; expiry is optional but defaults to config.defaultTtl. */
  async set(key: string, value: unknown, opts?: KvSetOptions): Promise<void> {
    const expiresAt = resolveExpiresAt(opts?.ttl, this.config.defaultTtl);
    await this.driver.set(this.qualify(key), serializeValue(value), expiresAt);
  }

  async delete(key: string): Promise<void> {
    await this.driver.delete(this.qualify(key));
  }

  async has(key: string): Promise<boolean> {
    return (await this.driver.get(this.qualify(key))) !== undefined;
  }

  /** Delete this namespace's keys for the current tenant, and only those. */
  async clear(): Promise<void> {
    const prefix = this.qualify("");
    for (const key of await this.driver.keys()) {
      if (key.startsWith(prefix)) await this.driver.delete(key);
    }
  }

  /** Namespaced view — returns a facade sharing this driver and config. */
  namespace(name: string): KvView {
    return new KvView(this, name.replace(/[:.]/g, "_"), this.config.defaultTtl);
  }

  private qualify(key: string): string {
    const parts = [this.config.namespace];
    const tenant = currentTenant();
    if (tenant !== undefined) parts.push(tenantKeyToken(tenant.tenantId));
    parts.push(key);
    return parts.join(":");
  }

  /** Qualify a namespaced key under the current tenant. */
  qualifyNamespace(namespace: string, key: string): string {
    const parts = [this.config.namespace];
    const tenant = currentTenant();
    if (tenant !== undefined) parts.push(tenantKeyToken(tenant.tenantId));
    parts.push(namespace, key);
    return parts.join(":");
  }
}

/** Scoped kv facade returned by `kv.namespace(name)`. */
export class KvView {
  constructor(
    private readonly parent: Kv,
    private readonly namespace: string,
    private readonly defaultTtl: number
  ) {}

  private qualify(key: string): string {
    return this.parent.qualifyNamespace(this.namespace, key);
  }

  async get(key: string): Promise<unknown | undefined> {
    const entry = await this.parent.driver.get(this.qualify(key));
    return entry === undefined ? undefined : deserializeValue(entry.value);
  }

  async set(key: string, value: unknown, opts?: KvSetOptions): Promise<void> {
    const expiresAt = resolveExpiresAt(opts?.ttl, this.defaultTtl);
    await this.parent.driver.set(
      this.qualify(key),
      serializeValue(value),
      expiresAt
    );
  }

  async delete(key: string): Promise<void> {
    await this.parent.driver.delete(this.qualify(key));
  }

  async has(key: string): Promise<boolean> {
    return (await this.parent.driver.get(this.qualify(key))) !== undefined;
  }
}

let defaultKv: Kv | undefined;
let kvStore: StoreDriver | undefined;

/** Build a Kv from `src/config/kv.ts` (called by the app kernel). */
export function initKv(config: KvConfig = {}): Kv {
  disconnectStore(kvStore);
  const driver = createStore(config, "kv");
  kvStore = driver;
  defaultKv = new Kv(driver, config);
  return defaultKv;
}

/** The process KV store, initialized on first app use. */
export function getKv(): Kv {
  if (defaultKv === undefined) initKv();
  return defaultKv!;
}

/** Reset the singleton (tests only). */
export function resetKv(): void {
  disconnectStore(kvStore);
  kvStore = undefined;
  defaultKv = undefined;
}
