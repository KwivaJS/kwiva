// Config sections read env via `env().X || fixed` (empty string falls back),
// with @kwiva/core's SECTION_KEY overlay applied on top.

import { describe, expect, test } from "bun:test";
import { loadConfig } from "@kwiva/core";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

describe("env-driven config", () => {
  test("empty env value falls back to the fixed default", async () => {
    const config = await loadConfig("src/config", ROOT, { APP_NAME: "" });
    expect(config.app?.name).toBe("helpdesk-app");
    expect(config.app?.host).toBe("localhost");
  });

  test("named env values are read and coerced", async () => {
    const config = await loadConfig("src/config", ROOT, {
      APP_NAME: "acme",
      APP_PORT: "4000",
      LOGGER_LEVEL: "warn",
    });
    expect(config.app?.name).toBe("acme");
    expect(config.app?.port).toBe(4000);
    expect(config.logger).toMatchObject({ level: "warn" });
  });
});
