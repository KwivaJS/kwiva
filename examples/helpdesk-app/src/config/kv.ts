import { defineConfig } from "@kwiva/core";

// `kv` — framework-owned core section (KvConfig). Same sealed store seam as
// `cache` but without tags; keys nest under `{prefix}:{namespace}:`. KV_*
// overrides apply per field (e.g. KV_DRIVER, KV_DEFAULT_TTL).
export default defineConfig({
  /** Built-in: memory | file | sqlite | redis | postgres (or a registered name). */
  driver: "memory",
  /** Second-level key scope after the app-level cache prefix. */
  namespace: "helpdesk",
  /** Default expiry in ms. 0 disables expiry. */
  defaultTtl: 300_000,
  /** File driver only: directory for persisted entries. */
  file: { dir: "./var/kv" },
  /** Redis/Postgres URL; leave undefined and let env supply it. */
  url: undefined,
  /** Env var names for connection details (values stay outside the repo). */
  env: {
    url: "KV_URL",
  },
});
