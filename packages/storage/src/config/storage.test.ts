import { describe, expect, test } from "bun:test";
import { ValidationError } from "@kwivajs/core";
import { validateStorageConfig } from "./storage";

describe("validateStorageConfig", () => {
  test("applies documented defaults", () => {
    const config = validateStorageConfig();
    expect(config.default).toBe("local");
    expect(config.disks.local).toEqual({
      driver: "local",
      root: "./storage/app",
    });
  });

  test("fills the local root and resolves a custom default", () => {
    const config = validateStorageConfig({
      default: "uploads",
      disks: { uploads: { driver: "local" }, cache: { driver: "memory" } },
    });
    expect(config.default).toBe("uploads");
    expect(config.disks.uploads?.root).toBe("./storage/app");
    expect(config.disks.cache).toEqual({ driver: "memory" });
  });

  test("rejects an unknown driver with a ValidationError", () => {
    expect(() =>
      validateStorageConfig({
        disks: { bad: { driver: "nope" as never } },
      })
    ).toThrow(ValidationError);
  });

  test("rejects a default that names no disk", () => {
    expect(() => validateStorageConfig({ default: "missing" })).toThrow(
      ValidationError
    );
  });

  test("normalizes tenant settings", () => {
    const config = validateStorageConfig({ tenant: { scoped: true } });
    expect(config.tenant).toEqual({ scoped: true, prefix: "" });
  });
});
