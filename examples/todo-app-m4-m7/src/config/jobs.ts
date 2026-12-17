import { defineConfig } from "@kwivajs/core";

// Jobs section (`src/config/jobs.ts`, M6) — the memory driver is the only
// engine at this scope (no external broker). `connections` seed per-queue
// drain priorities for `dispatch` defaults.
export default defineConfig({
  driver: "memory",
  defaultQueue: "default",
  concurrency: 4,
  scheduler: {
    enabled: true,
    tickMs: 60_000,
    timezone: "UTC",
  },
  connections: {
    default: { priority: 0 },
    mail: { priority: 10 },
  },
});
