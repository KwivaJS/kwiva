import { defineConfig } from "@kwiva/core";

// pg-boss is preferred; the bootstrap only installs it when DATABASE_URL is
// set, so hermetic dev/test keeps the in-process queue.
export default defineConfig({
  driver: "pg-boss",
  defaultQueue: "default",
  concurrency: 4,
  env: { DATABASE_URL: "DATABASE_URL" },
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
