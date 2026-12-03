import { defineConfig, env } from "@kwiva/core";

// `database` — owned by @kwiva/data (DatabaseConfig).
//
// PGLite is the default: hermetic in-process Postgres for dev/test. Setting
// DATABASE_URL opts into real Postgres, which is also what the pg-boss queue
// uses (see jobs.ts). Credentials are never stored in this file.
const E = env();

export default defineConfig({
  /** "pglite" (embedded default) or "postgres" (external). */
  driver: E.DATABASE_DRIVER || "pglite",
  /** PGLite file-persisted directory; unset = in-memory. */
  dataDir: E.DATABASE_DATA_DIR || undefined,
  /** Postgres URL — supplied via DATABASE_URL, never here. */
  url: E.DATABASE_URL || undefined,
  /** Connection parts (used when `url` is absent). */
  host: E.DATABASE_HOST || undefined,
  port: Number(E.DATABASE_PORT || "5432"),
  database: E.DATABASE_DATABASE || undefined,
  username: E.DATABASE_USERNAME || undefined,
  /** Password comes from the environment; no literal secret here. */
  password: E.DATABASE_PASSWORD || undefined,
  /** Pool sizing for the external driver (ignored by PGLite). */
  pool: {
    max: Number(E.DATABASE_POOL_MAX || "10"),
    idleTimeout: Number(E.DATABASE_POOL_IDLE_TIMEOUT || "30000"),
    connectionTimeout: Number(E.DATABASE_POOL_CONNECTION_TIMEOUT || "10000"),
    maxLifetime: Number(E.DATABASE_POOL_MAX_LIFETIME || "1800000"),
  },
});
