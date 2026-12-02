import { defineConfig } from "@kwiva/core";

// `app` — framework-owned core section (AppConfig). Every field is optional;
// the loader merges these values over its built-in defaults, then applies
// APP_* environment overrides (e.g. APP_PORT, APP_HOST).
export default defineConfig({
  /** App identity — used in boot names, logs and generated manifests. */
  name: "helpdesk-app",
  /** HTTP listen port. Default 3000, override with APP_PORT. */
  port: 3000,
  /** Bind address. Default "localhost", override with APP_HOST. */
  host: "localhost",
});
