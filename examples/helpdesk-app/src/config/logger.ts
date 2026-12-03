import { defineConfig, env } from "@kwiva/core";

// `logger` — framework-owned core section (LoggerConfig). Logging in runtime
// code goes through @kwiva/core's evlog-backed logger. LOGGER_LEVEL / LOGGER_SINK
// override the file values (same names here → idempotent).
const E = env();

export default defineConfig({
  /** Minimum level: debug | info | warn | error. */
  level: E.LOGGER_LEVEL || "info",
  /** Output shape: console | file | json. */
  sink: E.LOGGER_SINK || "console",
});
