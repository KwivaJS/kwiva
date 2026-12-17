// @kwivajs/core — cache domain: tagged TTL store with stampede protection (ADR-0019).
export { Cache, createCache, getCache, initCache, resetCache } from "./cache";
export type { CacheSetOptions, CacheWrapOptions } from "./cache";
export type { FencingToken, Lock, LockHandle, LockOptions } from "./lock";
