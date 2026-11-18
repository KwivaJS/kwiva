// Store builder — create the configured driver (ADR-0019).

import { createKeyvDriver } from "./keyv-adapter";
import type { StoreDriver } from "./store-contract";

export interface StoreSectionConfig {
  driver?: string;
  url?: string;
  file?: { dir?: string };
}

/** Create the configured store driver. Defaults to memory. */
export function createStore(
  config: StoreSectionConfig = {},
  purpose: "cache" | "kv" = "kv"
): StoreDriver {
  return createKeyvDriver(
    {
      driver: config.driver ?? "memory",
      url: config.url,
      file: config.file ? { dir: config.file.dir } : undefined,
    },
    purpose
  );
}
