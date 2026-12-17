import { defineConfig, env } from "@kwivajs/core";

// `logger` — framework-owned core section (LoggerConfig). Logging in runtime
// code goes through @kwivajs/core's evlog-backed logger. LOGGER_LEVEL / LOGGER_SINK
// override the file values (same names here → idempotent).
export default defineConfig({
  /** Minimum level: debug | info | warn | error. */
  level: env("LOGGER_LEVEL", "info"),
  /** Output shape: console | file | json. */
  sink: env("LOGGER_SINK", "console"),
});
