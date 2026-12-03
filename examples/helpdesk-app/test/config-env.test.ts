// Config sections read env with the keyed `env("VAR", default)` form (Laravel
// coercion, default only when the variable is UNSET). `cache.ts` / `kv.ts`
// keep the raw no-key mode (`env().VAR || fixed`). @kwiva/core's SECTION_KEY
// overlay still applies afterwards (it skips empty-string values).
//
// Config modules are imported once and cached by loadConfig, so a single test
// sets all env values before the first load and asserts every mode together.

import { afterEach, describe, expect, test } from "bun:test";
import { loadConfig } from "@kwiva/core";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const KEYS = [
  "APP_NAME",
  "APP_HOST",
  "APP_PORT",
  "LOGGER_LEVEL",
  "AUTH_SESSION_COOKIE_SECURE",
  "CACHE_PREFIX",
  "KV_NAMESPACE",
  "DATABASE_DATA_DIR",
  "DATABASE_DATABASE",
  "DATABASE_PASSWORD",
] as const;

afterEach(() => {
  for (const key of KEYS) delete process.env[key];
});

describe("env-driven config", () => {
  test("keyed form coerces; no-key cache/kv fall back on empty strings", async () => {
    Object.assign(process.env, {
      APP_NAME: "",
      APP_PORT: "4000",
      LOGGER_LEVEL: "warn",
      AUTH_SESSION_COOKIE_SECURE: "true",
      CACHE_PREFIX: "",
      KV_NAMESPACE: "",
    });
    const loaded = await loadConfig(
      "src/config",
      ROOT,
      process.env as Record<string, string | undefined>
    );

    // Keyed form: empty string is a real value, not a fallback trigger.
    expect(loaded.app?.name).toBe("");
    // Unset keyed value falls back; numeric env coerces.
    expect(loaded.app?.host).toBe("localhost");
    expect(loaded.app?.port).toBe(4000);
    expect(loaded.logger).toMatchObject({ level: "warn" });
    expect(
      (loaded.auth as { session?: { cookie?: { secure?: unknown } } })?.session
        ?.cookie?.secure
    ).toBe(true);
    // Optional keyed fields with no default are undefined when unset.
    const db = loaded.database as {
      dataDir?: unknown;
      database?: unknown;
      password?: unknown;
    };
    expect(db.dataDir).toBeUndefined();
    expect(db.database).toBeUndefined();
    expect(db.password).toBeUndefined();

    // No-key mode in cache.ts / kv.ts: `||` falls back on empty string.
    expect(loaded.cache?.prefix).toBe("helpdesk");
    expect(loaded.kv?.namespace).toBe("helpdesk");
  });
});
