import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import { loadConfig, envVarFor } from "./index";

const FIXTURES = join(import.meta.dir, "tests/fixtures/config");

describe("envVarFor", () => {
  test("maps section and key path to an upper-snake env var", () => {
    expect(envVarFor("app", "port")).toBe("APP_PORT");
    expect(envVarFor("database", "pool.max")).toBe("DATABASE_POOL_MAX");
    expect(envVarFor("logger", "level")).toBe("LOGGER_LEVEL");
    expect(envVarFor("client", "baseUrl")).toBe("CLIENT_BASE_URL");
  });
});

describe("loadConfig (ADR-0013)", () => {
  test("applies built-in defaults when no file overrides them", async () => {
    const config = await loadConfig("does-not-exist", FIXTURES, {});
    expect(config.app).toEqual({ port: 3000, host: "localhost" });
    expect(config.logger).toEqual({ level: "info", sink: "console" });
  });

  test("file values override built-in defaults", async () => {
    const config = await loadConfig(".", FIXTURES, {});
    expect(config.app).toMatchObject({
      port: 8080,
      url: "http://localhost:8080",
    });
  });

  test("keys sections by file name", async () => {
    const config = await loadConfig(".", FIXTURES, {});
    expect(config.database).toMatchObject({
      driver: "pglite",
      dataDir: "./var/pgdata",
    });
  });

  test("environment overrides file and defaults (env > file > defaults)", async () => {
    const config = await loadConfig(".", FIXTURES, {
      APP_PORT: "9999",
      DATABASE_DRIVER: "postgres",
    });
    expect(config.app).toMatchObject({ port: 9999 });
    expect(config.database).toMatchObject({ driver: "postgres" });
  });

  test("surfaces a config module that fails to load", async () => {
    await expect(
      loadConfig("broken-config", join(FIXTURES, ".."), {})
    ).rejects.toThrow(/failed to load/);
  });

  test("coerces numeric and boolean env values", async () => {
    const config = await loadConfig("does-not-exist", FIXTURES, {
      APP_PORT: "4242",
      LOGGER_SINK: "json",
    });
    expect(config.app).toMatchObject({ port: 4242 });
    expect(config.logger).toMatchObject({ sink: "json" });
  });
});
