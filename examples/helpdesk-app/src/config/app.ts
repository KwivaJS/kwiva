import { defineConfig, env } from "@kwivajs/core";

// `app` — framework-owned core section (AppConfig). Values read env through
// the keyed `env("VAR", default)` helper; loadConfig still applies APP_*
// overrides on top (same names → idempotent).
export default defineConfig({
  /** App identity; APP_NAME otherwise "helpdesk-app". */
  name: env("APP_NAME", "helpdesk-app"),
  /** Listen port; APP_PORT otherwise 3000. */
  port: env("APP_PORT", 3000),
  /** Bind address; APP_HOST otherwise "localhost". */
  host: env("APP_HOST", "localhost"),
});
