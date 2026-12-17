// Config sections read env with the keyed `env("VAR", default)` form (Laravel
// coercion, default only when the variable is UNSET). `cache.ts` / `kv.ts`
// keep the raw no-key mode (`env().VAR || fixed`). @kwivajs/core's SECTION_KEY
// overlay still applies afterwards (it skips empty-string values).
//
// Config modules evaluate once per process, so the probe runs in a fresh Bun
// subprocess: every env value is set before the first import and one run
// asserts every mode together.

import { describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

const SCRIPT = `
import { loadConfig } from "@kwivajs/core";
const loaded = await loadConfig(
  "src/config",
  process.env["PROBE_ROOT"],
  process.env
);
const auth = loaded.auth;
console.log(JSON.stringify({
  app: loaded.app,
  logger: loaded.logger,
  authCookieSecure: auth?.session?.cookie?.secure,
  cachePrefix: loaded.cache?.prefix,
  kvNamespace: loaded.kv?.namespace,
  database: {
    dataDir: loaded.database?.dataDir,
    database: loaded.database?.database,
    password: loaded.database?.password,
  },
}));
`;

describe("env-driven config", () => {
  test("keyed form coerces; no-key cache/kv fall back on empty strings", () => {
    const env: Record<string, string | undefined> = {
      ...process.env,
      PROBE_ROOT: ROOT,
      APP_NAME: "",
      APP_PORT: "4000",
      LOGGER_LEVEL: "warn",
      AUTH_SESSION_COOKIE_SECURE: "true",
      CACHE_PREFIX: "",
      KV_NAMESPACE: "",
    };
    delete env["DATABASE_DATA_DIR"];
    delete env["DATABASE_DATABASE"];
    delete env["DATABASE_PASSWORD"];
    const probe = Bun.spawnSync({
      cmd: ["bun", "-e", SCRIPT],
      cwd: ROOT,
      env,
    });
    expect(probe.exitCode).toBe(0);
    const loaded = JSON.parse(probe.stdout.toString()) as {
      app?: { name?: string; host?: string; port?: number };
      logger?: { level?: string };
      authCookieSecure?: boolean;
      cachePrefix?: string;
      kvNamespace?: string;
      database?: {
        dataDir?: unknown;
        database?: unknown;
        password?: unknown;
      };
    };
    // Keyed form: empty string is a real value, not a fallback trigger.
    expect(loaded.app?.name).toBe("");
    // Unset keyed value falls back; numeric env coerces.
    expect(loaded.app?.host).toBe("localhost");
    expect(loaded.app?.port).toBe(4000);
    expect(loaded.logger?.level).toBe("warn");
    expect(loaded.authCookieSecure).toBe(true);
    // No-key mode in cache.ts / kv.ts: `||` falls back on empty string.
    expect(loaded.cachePrefix).toBe("helpdesk");
    expect(loaded.kvNamespace).toBe("helpdesk");
    // Optional keyed fields: empty string is not a valid env ref value here,
    // so the loader keeps them undefined rather than empty.
    expect(loaded.database?.dataDir).toBeUndefined();
    expect(loaded.database?.database).toBeUndefined();
    expect(loaded.database?.password).toBeUndefined();
  }, 30_000);
});
