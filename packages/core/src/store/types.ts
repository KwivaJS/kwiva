// StoreDriver — the shared sealed seam for `cache` and `kv` (ADR-0019).
//
// Both stores speak to one opaque key/value contract; values are serialized
// by the caller (cache / kv). Drivers never see raw JS values, so `memory`
// and `file` are interchangeable and a future `redis` adapter slots in
// without changing either facade.
import type { StoreDriver as StoreDriverType } from "./store-contract";
export type StoreDriver = StoreDriverType;
export type { StoreEntry } from "./store-contract";

export type StoreDriverName =
  "memory" | "file" | "sqlite" | "redis" | "postgres";

export interface CacheConfig {
  /** Built-in drivers; external adapters register via the package seam. */
  driver?: StoreDriverName | string;
  /** Composed as `{prefix}:` before section keys. Default `kwiva`. */
  prefix?: string;
  /** Default TTL in milliseconds (60_000). `0` disables expiry. */
  defaultTtl?: number;
  /** Keep tag indexes (invalidateTags). Default true. */
  tags?: boolean;
  /** File driver only. */
  file?: { dir?: string };
  /** Redis/Postgres connection string (else CACHE_URL / DATABASE_URL env). */
  url?: string;
}

export interface KvConfig {
  driver?: StoreDriverName | string;
  /** Nest of all keys under `{prefix}:{namespace}:`. Default `app`. */
  namespace?: string;
  /** Default TTL in milliseconds (300_000). `0` disables expiry. */
  defaultTtl?: number;
  file?: { dir?: string };
  url?: string;
}

export const DEFAULT_CACHE_CONFIG: {
  driver: "memory";
  prefix: string;
  defaultTtl: number;
  tags: boolean;
  file: { dir: string };
} = {
  driver: "memory",
  prefix: "kwiva",
  defaultTtl: 60_000,
  tags: true,
  file: { dir: "./var/cache" },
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
