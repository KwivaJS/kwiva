import { defineConfig } from "@kwiva/core";

// `cache` — framework-owned core section (CacheConfig). The built-in memory
// driver is hermetic; driver-specific adapters read connection details from
// the env vars named in `env`, never from literal secrets. CACHE_* overrides
// apply to every field (e.g. CACHE_DRIVER, CACHE_DEFAULT_TTL).
export default defineConfig({
  /** Built-in: memory | file | sqlite | redis | postgres (or a registered name). */
  driver: "memory",
  /** Key namespace: `{prefix}:` is prepended to every cache key. */
  prefix: "helpdesk",
  /** Default expiry in ms. 0 disables expiry. Override with CACHE_DEFAULT_TTL. */
  defaultTtl: 30_000,
  /** Maintain tag indexes so `invalidateTags()` works. */
  tags: true,
  /** File driver only: directory for persisted entries. */
  file: { dir: "./var/cache" },
  /** Redis/Postgres URL; leave undefined and let env supply it. */
  url: undefined,
  /** Env var names for connection details (values stay outside the repo). */
  env: {
    url: "CACHE_URL",
  },
  /** Extra time an `swr` entry stays serveable after its logical TTL. */
  swrGraceMs: 60_000,
  /** Host hook for background refresh; omitted — SWR blocks for one call. */
  waitUntil: undefined,
});
