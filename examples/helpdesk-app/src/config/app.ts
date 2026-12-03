import { defineConfig, env } from "@kwiva/core";

// `app` — framework-owned core section (AppConfig). Values read env directly
// (`env().X || fixed` / `envString`) so the file is self-describing; loadConfig
// still applies APP_* overrides on top (same names → idempotent).
const E = env();

export default defineConfig({
  /** App identity; APP_NAME otherwise "helpdesk-app". */
  name: E.APP_NAME || "helpdesk-app",
  /** Listen port; APP_PORT otherwise 3000. */
  port: Number(E.APP_PORT || "3000"),
  /** Bind address; APP_HOST otherwise "localhost". */
  host: E.APP_HOST || "localhost",
});
