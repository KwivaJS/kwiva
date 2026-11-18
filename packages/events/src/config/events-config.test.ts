import { afterEach, describe, expect, test } from "bun:test";

import {
  getEventsConfig,
  resetEventsConfig,
  setEventsConfig,
  validateEventsConfig,
} from "./events-config";

afterEach(() => resetEventsConfig());

describe("validateEventsConfig", () => {
  test("returns a normalized section", () => {
    expect(validateEventsConfig({ driver: "queued", prefix: "app" })).toEqual({
      driver: "queued",
      prefix: "app",
    });
    expect(validateEventsConfig({})).toEqual({});
  });

  test("rejects a non-object section", () => {
    expect(() => validateEventsConfig([])).toThrow(/must be an object/);
  });

  test("rejects an unknown driver", () => {
    expect(() => validateEventsConfig({ driver: "kafka" })).toThrow(
      /events.driver must be one of/
    );
  });

  test("rejects a non-string prefix", () => {
    expect(() => validateEventsConfig({ prefix: 1 })).toThrow(
      /events.prefix must be a string/
    );
  });
});

describe("events config lifecycle", () => {
  test("sets, reads, and resets the process-wide config", () => {
    expect(getEventsConfig()).toBeUndefined();
    setEventsConfig({ driver: "sync" });
    expect(getEventsConfig()).toEqual({ driver: "sync" });
    resetEventsConfig();
    expect(getEventsConfig()).toBeUndefined();
  });
});
