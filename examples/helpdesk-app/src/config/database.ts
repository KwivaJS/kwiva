import { defineConfig } from "@kwiva/core";

// `database` — owned by @kwiva/data (DatabaseConfig).
//
// PGLite is the default: hermetic, in-process Postgres for dev/test with no
// external server. Setting DATABASE_URL opts into a real Postgres, which is
// also what the pg-boss queue adapter uses in production (see jobs.ts).
// Secrets (password, URL) are never stored here — supply DATABASE_URL or the
// standard PG* variables in the environment. DATABASE_* overrides apply to
// the remaining fields.
export default defineConfig({
  /** "pglite" (embedded default) or "postgres" (external server). */
  driver: "pglite",
  /** PGLite file-persisted directory; omit for a fresh in-memory database. */
  dataDir: undefined,
  /** Postgres connection URL — supplied via DATABASE_URL, never here. */
  url: undefined,
  /** Connection parts (used when `url` is absent): PGHOST / DATABASE_HOST. */
  host: undefined,
  port: 5432,
  database: undefined,
  username: undefined,
  /** Password comes from PGPASSWORD / DATABASE_PASSWORD at runtime. */
  password: undefined,
  /** Pool sizing for the external driver (ignored by PGLite). */
  pool: {
    max: 10,
    idleTimeout: 30_000,
    connectionTimeout: 10_000,
    maxLifetime: 1_800_000,
  },
});
