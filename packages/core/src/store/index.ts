// @kwivajs/core — store domain: StoreDriver contract + Keyv adapter (sealed).
export type { StoreDriver, StoreEntry } from "./store-contract";
export { KeyvStore, createKeyvDriver } from "./keyv-adapter";
export type { KeyvDriverName, KeyvStoreConfig } from "./keyv-adapter";
export {
  createStore,
  registerStoreDriver,
  unregisterStoreDriver,
} from "./driver";
export type { StoreDriverFactory, StoreSectionConfig } from "./driver";
export { serializeValue, deserializeValue } from "./encoding";
export {
  DEFAULT_CACHE_CONFIG,
  DEFAULT_KV_CONFIG,
  type CacheConfig,
  type KvConfig,
  type StoreDriverName,
} from "./types";
