// KV — raw key-value store without tags (ADR-0019).
//
// Minimal durable partition for queues, session caches and ephemeral locks.
// No tag index, no canonical `cache` semantics — callers use kv when
// invalidation tags are meaningless. Each Kv owns its driver instance.
//
// Mounts route a key subtree to another driver (see `./mount`): the longest
// matching base wins, and keys are written under `${base}:` on that driver.

import { currentTenant, tenantKeyToken } from "../context/tenant-als";
import { createStore, disconnectStore } from "../store/driver";
import type { StoreDriver } from "../store/store-contract";
import type { KvConfig, StoreDriverName } from "../store/types";
import { DEFAULT_KV_CONFIG } from "../store/types";
import { KvMounts, type KvMountOptions } from "./mount";

export interface KvSetOptions {
  /** Milliseconds; `0` = no expiry; omitted = config.defaultTtl. */
  ttl?: number;
}

/** Where one logical key lives: driver, final key and effective TTL. */
interface KvLocation {
  driver: StoreDriver;
  key: string;
  defaultTtl: number;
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
    tenant?: string;
    defaultTtl: number;
    fileDir: string;
    url?: string;
  };
  private readonly mountRegistry = new KvMounts();

  constructor(
    readonly driver: StoreDriver,
    config: KvConfig = {}
  ) {
    this.config = {
      driver: config.driver ?? DEFAULT_KV_CONFIG.driver,
      namespace: config.namespace ?? DEFAULT_KV_CONFIG.namespace,
      defaultTtl: config.defaultTtl ?? DEFAULT_KV_CONFIG.defaultTtl,
      fileDir: config.file?.dir ?? DEFAULT_KV_CONFIG.file.dir,
      ...(config.tenant === undefined ? {} : { tenant: config.tenant }),
      ...(config.url === undefined ? {} : { url: config.url }),
    };
    this.mountRegistry.install(config.mounts);
  }

  /** Route `base` (and every nested key) to `driver`; replaces a mount. */
  mount(
    base: string,
    driver: StoreDriverName | StoreDriver,
    options: KvMountOptions = {}
  ): this {
    this.mountRegistry.add(base, driver, options);
    return this;
  }

  /** Remove the mount at `base`; false when nothing was mounted there. */
  unmount(base: string): boolean {
    return this.mountRegistry.remove(base);
  }

  /** Mounted bases, sorted. */
  mounts(): string[] {
    return this.mountRegistry.list();
  }

  /** Disconnect drivers created by mounts and drop every mount (internal). */
  disconnectMounts(): void {
    this.mountRegistry.disconnect();
  }

  /** Read `key`; `undefined` on miss or expiry. */
  async get(key: string): Promise<unknown | undefined> {
    const target = this.locate(key);
    const entry = await target.driver.get(target.key);
    return entry?.value;
  }

  /** Write `key`; expiry is optional but defaults to config.defaultTtl. */
  async set(key: string, value: unknown, opts?: KvSetOptions): Promise<void> {
    const target = this.locate(key);
    const expiresAt = resolveExpiresAt(opts?.ttl, target.defaultTtl);
    await target.driver.set(target.key, value, expiresAt);
  }

  async delete(key: string): Promise<void> {
    const target = this.locate(key);
    await target.driver.delete(target.key);
  }

  async has(key: string): Promise<boolean> {
    const target = this.locate(key);
    return (await target.driver.get(target.key)) !== undefined;
  }

  /** Add to a counter, preserving its TTL; returns the new value. */
  async increment(key: string, by = 1): Promise<number> {
    const target = this.locate(key);
    if (target.driver.increment !== undefined) {
      return target.driver.increment(target.key, by);
    }
    const entry = await target.driver.get(target.key);
    const base =
      typeof entry?.value === "number" && Number.isFinite(entry.value)
        ? entry.value
        : 0;
    const next = base + by;
    await target.driver.set(target.key, next, entry?.expiresAt);
    return next;
  }

  /** Delete this namespace's keys for the current tenant, and only those. */
  async clear(): Promise<void> {
    const tenant = this.tenantToken();
    await this.clearPrefix(this.driver, this.qualifyWith("", tenant));
    for (const mount of this.mountRegistry.values()) {
      const mountTenant = this.tenantToken(mount.tenant);
      const root = [
        mount.base,
        ...(mountTenant === undefined ? [] : [mountTenant]),
      ].join(":");
      await this.clearPrefix(mount.driver, `${root}:`);
      await mount.driver.delete(root);
    }
  }

  /** Namespaced view — returns a facade sharing this driver and config. */
  namespace(name: string): KvView {
    return new KvView(this, name.replace(/[:.]/g, "_"), this.config.defaultTtl);
  }

  private async clearPrefix(
    driver: StoreDriver,
    prefix: string
  ): Promise<void> {
    for (const key of await driver.keys(prefix)) {
      await driver.delete(key);
    }
  }

  private tenantToken(override?: string): string | undefined {
    const configured = override ?? this.config.tenant;
    if (configured !== undefined) {
      return tenantKeyToken(configured);
    }
    const tenant = currentTenant();
    return tenant === undefined ? undefined : tenantKeyToken(tenant.tenantId);
  }

  /** Resolve a caller key against the mount table (longest base wins). */
  private locate(key: string): KvLocation {
    const mount = this.mountRegistry.match(key);
    const tenant = this.tenantToken(mount?.tenant);
    if (mount === undefined) {
      return {
        driver: this.driver,
        key: this.qualifyWith(key, tenant),
        defaultTtl: this.config.defaultTtl,
      };
    }
    const rest =
      key.length > mount.base.length ? key.slice(mount.base.length + 1) : "";
    const parts = [mount.base];
    if (tenant !== undefined) parts.push(tenant);
    if (rest !== "") parts.push(rest);
    return {
      driver: mount.driver,
      key: parts.join(":"),
      defaultTtl: mount.defaultTtl ?? this.config.defaultTtl,
    };
  }

  private qualifyWith(key: string, tenant: string | undefined): string {
    const parts = [this.config.namespace];
    if (tenant !== undefined) parts.push(tenant);
    parts.push(key);
    return parts.join(":");
  }

  /** Qualify a namespaced key under the current tenant. */
  qualifyNamespace(namespace: string, key: string): string {
    const parts = [this.config.namespace];
    const tenant = this.tenantToken();
    if (tenant !== undefined) parts.push(tenant);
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

  private path(key: string): string {
    return `${this.namespace}:${key}`;
  }

  async get(key: string): Promise<unknown | undefined> {
    return this.parent.get(this.path(key));
  }

  async set(key: string, value: unknown, opts?: KvSetOptions): Promise<void> {
    await this.parent.set(this.path(key), value, {
      ttl: opts?.ttl ?? this.defaultTtl,
    });
  }

  async delete(key: string): Promise<void> {
    await this.parent.delete(this.path(key));
  }

  async has(key: string): Promise<boolean> {
    return this.parent.has(this.path(key));
  }
}

/** Build an independent Kv (and its driver) from a config section. */
export function createKv(config: KvConfig = {}): Kv {
  return new Kv(createStore(config, "kv"), config);
}

let defaultKv: Kv | undefined;
let kvStore: StoreDriver | undefined;

/** Build a Kv from `src/config/kv.ts` (called by the app kernel). */
export function initKv(config: KvConfig = {}): Kv {
  defaultKv?.disconnectMounts();
  disconnectStore(kvStore);
  const kv = createKv(config);
  kvStore = kv.driver;
  defaultKv = kv;
  return kv;
}

/**
 * The process KV store, initialized on first app use.
 * @deprecated Prefer an app-owned instance (`createKv` / `app.kv`).
 */
export function getKv(): Kv {
  if (defaultKv === undefined) initKv();
  return defaultKv!;
}

/** Reset the ambient instance (tests only). */
export function resetKv(): void {
  defaultKv?.disconnectMounts();
  disconnectStore(kvStore);
  kvStore = undefined;
  defaultKv = undefined;
}
