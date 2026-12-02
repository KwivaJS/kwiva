import { defineConfig } from "@kwiva/core";

// `jobs` — owned by @kwiva/jobs (JobsConfig).
//
// pg-boss is preferred for durable queues. The bootstrap only installs it when
// a database is available: with the PGLite default it shares the embedded
// Postgres via jobs-pg-boss; setting DATABASE_URL opts into a real Postgres.
// With neither, the in-process memory queue remains active. Credentials are
// named in `env`, never stored here. JOBS_* overrides apply per field.
export default defineConfig({
  /** Built-in in-process "memory" or the opt-in "pg-boss" adapter. */
  driver: "pg-boss",
  /** Names of env vars the driver reads (e.g. DATABASE_URL). */
  env: { DATABASE_URL: "DATABASE_URL" },
  /** Queue used when a job does not declare one. */
  defaultQueue: "default",
  /** Max concurrent jobs drained per queue. */
  concurrency: 4,
  scheduler: {
    /** Enable the built-in cron ticker. */
    enabled: true,
    /** Poll interval in milliseconds. */
    tickMs: 60_000,
    /** IANA timezone for cron evaluation. */
    timezone: "UTC",
  },
  /** Per-queue drain priorities; higher values run first. */
  connections: {
    default: { priority: 0 },
    mail: { priority: 10 },
  },
});
