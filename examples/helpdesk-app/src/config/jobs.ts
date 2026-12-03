import { defineConfig, env } from "@kwiva/core";

// `jobs` — owned by @kwiva/jobs (JobsConfig).
//
// pg-boss is preferred. The bootstrap installs it when a database is available
// (PGLite shares its embedded Postgres; DATABASE_URL opts into real Postgres).
// With neither, the in-process memory queue remains active. Credentials are
// named in `env`, never stored here. JOBS_* overrides apply on top.
const E = env();

export default defineConfig({
  /** memory (in-process) or pg-boss (durable adapter). */
  driver: E.JOBS_DRIVER || "pg-boss",
  /** Env var names the driver reads (values stay in the environment). */
  env: { DATABASE_URL: "DATABASE_URL" },
  /** Queue used when a job does not declare one. */
  defaultQueue: E.JOBS_DEFAULT_QUEUE || "default",
  /** Max concurrent jobs per queue. */
  concurrency: Number(E.JOBS_CONCURRENCY || "4"),
  scheduler: {
    enabled: E.JOBS_SCHEDULER_ENABLED !== "false",
    tickMs: Number(E.JOBS_SCHEDULER_TICK_MS || "60000"),
    timezone: E.JOBS_SCHEDULER_TIMEZONE || "UTC",
  },
  /** Per-queue drain priorities; higher values run first. */
  connections: {
    default: { priority: 0 },
    mail: { priority: 10 },
  },
});
