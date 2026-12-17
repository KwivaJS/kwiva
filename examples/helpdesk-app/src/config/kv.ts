import { defineConfig, env } from "@kwivajs/core";

// `kv` — core section (KvConfig). Same sealed store seam as `cache` but
// without tags; keys nest under `{prefix}:{namespace}:`. KV_* overrides apply.
const E = env();

export default defineConfig({
  /** memory | file | sqlite | redis | postgres (or a registered name). */
  driver: E.KV_DRIVER || "memory",
  /** Second-level key scope after the app-level prefix. */
  namespace: E.KV_NAMESPACE || "helpdesk",
  /** Default TTL in ms; 0 disables expiry. */
  defaultTtl: Number(E.KV_DEFAULT_TTL || "300000"),
  /** File driver only. */
  file: { dir: E.KV_FILE_DIR || "./var/kv" },
  /** Redis/Postgres URL: supplied via KV_URL, never stored here. */
  url: E.KV_URL || undefined,
  /** Env var names for connection details (values stay outside the repo). */
  env: { url: "KV_URL" },
});
