// StoreDriver — the shared sealed seam for `cache` and `kv` (ADR-0019).
//
// Both stores speak to one opaque key/value contract; the memory driver keeps
// raw values, external drivers own their codec. Drivers never leak engine
// types, so `memory` and `file` are interchangeable and a future `redis`
// adapter slots in without changing either facade.
import type { EnvRefs } from "../config/env";
import type { StoreDriver as StoreDriverType } from "./store-contract";
export type StoreDriver<T = unknown> = StoreDriverType<T>;
export type { StoreEntry } from "./store-contract";

export type StoreDriverName =
  "memory" | "file" | "sqlite" | "redis" | "postgres";

/** Which facade owns a store instance (kept distinct over the wire). */
export type StorePurpose = "cache" | "kv";

export interface CacheConfig {
  /** Built-in drivers; external adapters register via the package seam. */
  driver?: StoreDriverName | string;
  /** Composed as `{prefix}:` before section keys. Default `kwiva`. */
  prefix?: string;
  /** Tenant id for this instance; overrides the ambient tenant scope. */
  tenant?: string;
  /** Default TTL in milliseconds (60_000). `0` disables expiry. */
  defaultTtl?: number;
  /** Keep tag indexes (invalidateTags). Default true. */
  tags?: boolean;
  /** File driver only. */
  file?: { dir?: string };
  /** Redis/Postgres connection string (else CACHE_URL / DATABASE_URL env). */
  url?: string;
  /** Env var names for connection details; config stores names, not secrets. */
  env?: EnvRefs;
  /** Extra time an `swr` entry remains serveable after its logical TTL. */
  swrGraceMs?: number;
  /** Host hook for background refresh; without it, SWR blocks for one call. */
  waitUntil?: (task: Promise<unknown>) => void;
}

export interface KvConfig {
  driver?: StoreDriverName | string;
  /** Nest of all keys under `{prefix}:{namespace}:`. Default `app`. */
  namespace?: string;
  /** Tenant id for this instance; overrides the ambient tenant scope. */
  tenant?: string;
  /** Default TTL in milliseconds (300_000). `0` disables expiry. */
  defaultTtl?: number;
  file?: { dir?: string };
  url?: string;
  /** Env var names for connection details; config stores names, not secrets. */
  env?: EnvRefs;
}

export const DEFAULT_CACHE_CONFIG: {
  driver: "memory";
  prefix: string;
  defaultTtl: number;
  tags: boolean;
  file: { dir: string };
  swrGraceMs: number;
} = {
  driver: "memory",
  prefix: "kwiva",
  defaultTtl: 60_000,
  tags: true,
  file: { dir: "./var/cache" },
  swrGraceMs: 60_000,
};

export const DEFAULT_KV_CONFIG: {
  driver: "memory";
  namespace: string;
  defaultTtl: number;
  file: { dir: string };
} = {
  driver: "memory",
  namespace: "app",
  defaultTtl: 300_000,
  file: { dir: "./var/kv" },
};
