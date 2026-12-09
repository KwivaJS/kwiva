import { afterEach, describe, expect, test } from "bun:test";

import {
  DEFAULT_SERVER_CONFIG,
  getServerConfig,
  resolveServerLimits,
  setServerConfig,
  validateServerConfig,
} from "./options";

afterEach(() => setServerConfig(DEFAULT_SERVER_CONFIG));

describe("validateServerConfig", () => {
  test("accepts an empty or valid section", () => {
    expect(validateServerConfig(undefined)).toEqual({});
    expect(
      validateServerConfig({
        preset: "production",
        maxRequestBodySize: 1024,
        idleTimeout: 30,
        trustProxy: true,
        rateLimit: { max: 10, windowMs: 1000 },
      })
    ).toMatchObject({ preset: "production", maxRequestBodySize: 1024 });
  });

  test("rejects bad values", () => {
    expect(() => validateServerConfig("x")).toThrow(/must be an object/);
    expect(() => validateServerConfig({ preset: "nope" })).toThrow(/preset/);
    expect(() => validateServerConfig({ maxRequestBodySize: -1 })).toThrow(
      /maxRequestBodySize/
    );
    expect(() => validateServerConfig({ idleTimeout: 1.5 })).toThrow(
      /idleTimeout/
    );
    expect(() => validateServerConfig({ trustProxy: "yes" })).toThrow(
      /trustProxy/
    );
    expect(() => validateServerConfig({ rateLimit: { max: 0 } })).toThrow(
      /rateLimit.max/
    );
  });
});

describe("resolveServerLimits", () => {
  test("presets supply defaults and explicit values win", () => {
    expect(resolveServerLimits({ preset: "production" })).toEqual({
      development: false,
      idleTimeout: 60,
      maxRequestBodySize: 10 * 1024 * 1024,
    });
    expect(
      resolveServerLimits({ preset: "production", idleTimeout: 5 })
    ).toMatchObject({ idleTimeout: 5 });
    expect(resolveServerLimits()).toEqual({
      development: true,
      idleTimeout: 0,
    });
  });
});
