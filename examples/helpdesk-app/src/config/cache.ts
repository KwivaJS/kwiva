import { defineConfig, env } from "@kwivajs/core";

// `cache` — core section (CacheConfig). Memory driver is hermetic; adapter
// connection details live in env (names in `env`, never literal secrets).
// CACHE_* overrides apply on top (same names here → idempotent).
const E = env();

export default defineConfig({
  /** memory | file | sqlite | redis | postgres (or a registered name). */
  driver: E.CACHE_DRIVER || "memory",
  /** Key prefix: `{prefix}:` precedes every cache key. */
  prefix: E.CACHE_PREFIX || "helpdesk",
  /** Default TTL in ms; 0 disables expiry. */
  defaultTtl: Number(E.CACHE_DEFAULT_TTL || "30000"),
  /** Maintain tag indexes for invalidateTags(). */
  tags: E.CACHE_TAGS !== "false",
  /** File driver only. */
  file: { dir: E.CACHE_FILE_DIR || "./var/cache" },
  /** Redis/Postgres URL: read from the environment, not stored here. */
  url: E.CACHE_URL || undefined,
  /** Env var names for connection details (values stay outside the repo). */
  env: { url: "CACHE_URL" },
  /** Extra time an `swr` entry stays serveable after its logical TTL. */
  swrGraceMs: Number(E.CACHE_SWR_GRACE_MS || "60000"),
  /** Host hook for background refresh; omitted (SWR blocks for one call). */
  waitUntil: undefined,
});
