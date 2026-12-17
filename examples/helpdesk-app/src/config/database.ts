import { defineConfig, env } from "@kwivajs/core";

// `database` — owned by @kwivajs/data (DatabaseConfig).
//
// PGLite is the default: hermetic in-process Postgres for dev/test. Setting
// DATABASE_URL opts into real Postgres, which is also what the pg-boss queue
// uses (see jobs.ts). Credentials are never stored in this file.
// Optional fields use `env("K")`, which returns `undefined` when the variable
// is unset (PGLite must see `undefined`, never `null`, for `dataDir`).
export default defineConfig({
  /** "pglite" (embedded default) or "postgres" (external). */
  driver: env("DATABASE_DRIVER", "pglite"),
  /** PGLite file-persisted directory; unset = in-memory. */
  dataDir: env("DATABASE_DATA_DIR"),
  /** Postgres URL — supplied via DATABASE_URL, never here. */
  url: env("DATABASE_URL"),
  /** Connection parts (used when `url` is absent). */
  host: env("DATABASE_HOST"),
  port: env("DATABASE_PORT", 5432),
  database: env("DATABASE_DATABASE"),
  username: env("DATABASE_USERNAME"),
  /** Password comes from the environment; no literal secret here. */
  password: env("DATABASE_PASSWORD"),
  /** Pool sizing for the external driver (ignored by PGLite). */
  pool: {
    max: env("DATABASE_POOL_MAX", 10),
    idleTimeout: env("DATABASE_POOL_IDLE_TIMEOUT", 30000),
    connectionTimeout: env("DATABASE_POOL_CONNECTION_TIMEOUT", 10000),
    maxLifetime: env("DATABASE_POOL_MAX_LIFETIME", 1800000),
  },
});
