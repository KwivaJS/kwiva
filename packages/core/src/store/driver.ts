// Store builder — create the configured driver (ADR-0019).

import { checkEnvRefs, readEnvRef, type EnvRefs } from "../config/env";
import { createLogger } from "../logger/logger";
import { createKeyvDriver } from "./keyv-adapter";
import { MemoryStore } from "./memory-driver";
import type { StoreDriver } from "./store-contract";
import type { StorePurpose } from "./types";

export interface StoreSectionConfig {
  driver?: string;
  url?: string;
  env?: EnvRefs;
  file?: { dir?: string };
}

/** Factory for an opt-in driver supplied by a `@kwivajs/*` provider package. */
export type StoreDriverFactory = (
  config: StoreSectionConfig,
  purpose: StorePurpose
) => StoreDriver;

const externalDrivers = new Map<string, StoreDriverFactory>();

/** Register an external driver name (e.g. `redis-direct`). Replaces on repeat. */
export function registerStoreDriver(
  name: string,
  factory: StoreDriverFactory
): void {
  externalDrivers.set(name, factory);
}

/** Remove an external driver registration. */
export function unregisterStoreDriver(name: string): void {
  externalDrivers.delete(name);
}

/**
 * Create the configured store driver. Defaults to the native memory driver;
 * registered external drivers win over the built-in names.
 */
export function createStore(
  config: StoreSectionConfig = {},
  purpose: StorePurpose = "kv"
): StoreDriver {
  const name = config.driver ?? "memory";
  checkEnvRefs(config.env, `${purpose}.env`);
  const url = config.url ?? readEnvRef(config.env ?? {}, "url");
  const resolved = { ...config, url };
  const external = externalDrivers.get(name);
  if (external !== undefined) return external(resolved, purpose);
  if (name === "memory") return new MemoryStore();
  return createKeyvDriver(
    {
      driver: name,
      url,
      file: config.file ? { dir: config.file.dir } : undefined,
    },
    purpose
  );
}

/** Best-effort disconnect of a store driver (no-op when it has none). */
export function disconnectStore(store: StoreDriver | undefined): void {
  const disconnect = store?.disconnect;
  if (disconnect === undefined || store === undefined) return;
  const report = (error: unknown): void => {
    createLogger().error("store disconnect failed", {
      cause: error instanceof Error ? error.message : String(error),
    });
  };
  try {
    const result = disconnect.call(store) as unknown;
    if (result instanceof Promise) void result.catch(report);
  } catch (error) {
    report(error);
  }
}
