import { defineConfig } from "@kwiva/core";

// `logger` — framework-owned core section (LoggerConfig). Logging in
// framework runtime code goes through @kwiva/core's evlog-backed logger;
// this section sets its process-wide defaults. Env overrides: LOGGER_LEVEL,
// LOGGER_SINK.
export default defineConfig({
  /** Minimum level emitted: debug | info | warn | error. Default "info". */
  level: "info",
  /** Output shape: console | file | json. Default "console". */
  sink: "console",
});
