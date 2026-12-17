// KV mounts (ADR-0019 extension) — route key subtrees to another store.
//
// A mount binds a base path to its own StoreDriver. Keys under the base are
// written to that driver with a `${base}:` prefix (after the tenant token), so
// one driver can safely back several mounts. The longest matching base wins,
// which makes nested mounts (`a` and `a:b`) unambiguous.

import type { EnvRefs } from "../config/env";
import { ValidationError } from "../errors";
import { createStore, disconnectStore } from "../store/driver";
import type { StoreDriver } from "../store/store-contract";
import type { StoreDriverName } from "../store/types";

/** Options accepted when mounting a driver. */
export interface KvMountOptions {
  /** Store connection details when the driver is named, not passed in. */
  file?: { dir?: string };
  url?: string;
  env?: EnvRefs;
  /** Tenant id for this mount; overrides the facade/ambient tenant scope. */
  tenant?: string;
  /** Default TTL (ms) for keys under this mount; falls back to the facade. */
  defaultTtl?: number;
}

/** One `mounts` entry in `KvConfig`. */
export interface KvMountConfig {
  driver: StoreDriverName;
  options?: KvMountOptions;
}

declare module "../store/types" {
  interface KvConfig {
    /** Initial mounts installed by the Kv constructor / `initKv`. */
    mounts?: Record<string, KvMountConfig>;
  }
}

/** A resolved mount: base path, driver, and who owns the driver. */
export interface KvMount {
  base: string;
  driver: StoreDriver;
  /** True when the mount created the driver and must disconnect it. */
  owned: boolean;
  tenant?: string;
  defaultTtl?: number;
}

/** Normalize a mount base: trim space and trailing separators. */
export function normalizeMountBase(base: string): string {
  const normalized =
    typeof base === "string" ? base.trim().replace(/:+$/, "") : "";
  if (normalized === "") {
    throw new ValidationError("kv mount base must be a non-empty string");
  }
  return normalized;
}

function createMountDriver(
  driver: StoreDriverName,
  options: KvMountOptions
): StoreDriver {
  return createStore(
    {
      driver,
      ...(options.file === undefined ? {} : { file: options.file }),
      ...(options.url === undefined ? {} : { url: options.url }),
      ...(options.env === undefined ? {} : { env: options.env }),
    },
    "kv"
  );
}

/** The mount table of one Kv facade. */
export class KvMounts {
  private readonly entries = new Map<string, KvMount>();

  /** Install (or replace) a mount; returns the resolved entry. */
  add(
    base: string,
    driver: StoreDriverName | StoreDriver,
    options: KvMountOptions = {}
  ): KvMount {
    const normalized = normalizeMountBase(base);
    this.remove(normalized);
    const owned = typeof driver === "string";
    const entry: KvMount = {
      base: normalized,
      driver: owned ? createMountDriver(driver, options) : driver,
      owned,
      ...(options.tenant === undefined ? {} : { tenant: options.tenant }),
      ...(options.defaultTtl === undefined
        ? {}
        : { defaultTtl: options.defaultTtl }),
    };
    this.entries.set(normalized, entry);
    return entry;
  }

  /** Remove one mount (disconnecting a driver it created); true when found. */
  remove(base: string): boolean {
    const normalized = base.trim().replace(/:+$/, "");
    const entry = this.entries.get(normalized);
    if (entry === undefined) return false;
    this.entries.delete(normalized);
    if (entry.owned) disconnectStore(entry.driver);
    return true;
  }

  /** Install every configured mount (constructor / initKv). */
  install(mounts: Record<string, KvMountConfig> | undefined): void {
    for (const [base, entry] of Object.entries(mounts ?? {})) {
      this.add(base, entry.driver, entry.options);
    }
  }

  /** Mounted bases, sorted for deterministic output. */
  list(): string[] {
    return [...this.entries.keys()].sort();
  }

  /** The longest mount whose base is a path prefix of `key`. */
  match(key: string): KvMount | undefined {
    let best: KvMount | undefined;
    for (const entry of this.entries.values()) {
      const matches = key === entry.base || key.startsWith(`${entry.base}:`);
      if (!matches) continue;
      if (best === undefined || entry.base.length > best.base.length) {
        best = entry;
      }
    }
    return best;
  }

  values(): KvMount[] {
    return [...this.entries.values()];
  }

  /** Disconnect every owned driver and drop all mounts. */
  disconnect(): void {
    for (const entry of this.entries.values()) {
      if (entry.owned) disconnectStore(entry.driver);
    }
    this.entries.clear();
  }
}
