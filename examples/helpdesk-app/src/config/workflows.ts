import { defineConfig, env } from "@kwivajs/core";

// `workflows` — owned by @kwivajs/workflows (ADR-0140). With DATABASE_URL the
// backend is a standalone Postgres; otherwise the app's embedded PGLite is
// used (the instance is injected at boot), so `kwiva dev` runs workflows
// in-process without a second process.
const url = process.env["DATABASE_URL"];

const worker = {
  concurrency: env("WORKFLOWS_CONCURRENCY", 2),
  leaseDurationMs: env("WORKFLOWS_LEASE_DURATION_MS", 30_000),
};

export default defineConfig(
  url === undefined || url === ""
    ? {
        backend: "pglite" as const,
        pglite: {
          schema: env("WORKFLOWS_SCHEMA", "openworkflow"),
          runMigrations: env("WORKFLOWS_RUN_MIGRATIONS", true),
        },
        worker,
      }
    : {
        backend: "postgres" as const,
        postgres: {
          url,
          schema: env("WORKFLOWS_SCHEMA", "openworkflow"),
          runMigrations: env("WORKFLOWS_RUN_MIGRATIONS", true),
        },
        worker,
      }
);
