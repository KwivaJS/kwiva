// validateJobsConfig tests — good/bad section shapes.

import { describe, expect, test } from "bun:test";

import { defaultJobsConfig, validateJobsConfig } from "./config";

describe("validateJobsConfig", () => {
  test("accepts an absent section and minimal/driver-only shapes", () => {
    expect(() => validateJobsConfig(undefined)).not.toThrow();
    expect(() => validateJobsConfig({ driver: "memory" })).not.toThrow();
    expect(() =>
      validateJobsConfig({
        driver: "memory",
        defaultQueue: "mail",
        concurrency: 8,
        scheduler: { enabled: true, tickMs: 30_000, timezone: "UTC" },
      })
    ).not.toThrow();
  });

  test("returns the memory default config", () => {
    expect(defaultJobsConfig()).toEqual({ driver: "memory" });
  });

  test("ignores unknown keys (additive evolution)", () => {
    expect(() =>
      validateJobsConfig({ driver: "memory", future: { redis: true } })
    ).not.toThrow();
  });

  test("rejects non-object sections", () => {
    for (const bad of [null, "jobs", 42, ["memory"]]) {
      expect(() => validateJobsConfig(bad), String(bad)).toThrow(TypeError);
    }
  });

  test("accepts the closed set of queue drivers", () => {
    expect(() => validateJobsConfig({ driver: "memory" })).not.toThrow();
    expect(() =>
      validateJobsConfig({
        driver: "pg-boss",
        env: { connectionString: "DATABASE_URL" },
      })
    ).not.toThrow();
  });

  test("rejects missing or unknown drivers", () => {
    expect(() => validateJobsConfig({})).toThrow(TypeError);
    expect(() => validateJobsConfig({ driver: "redis" })).toThrow(TypeError);
    expect(() => validateJobsConfig({ driver: undefined })).toThrow(TypeError);
  });

  test("rejects literal credentials in env references", () => {
    expect(() =>
      validateJobsConfig({
        driver: "pg-boss",
        env: { connectionString: "postgres://local/db" },
      })
    ).toThrow(/jobs\.env\.connectionString/);
  });

  test("rejects malformed queue/concurrency fields", () => {
    expect(() =>
      validateJobsConfig({ driver: "memory", defaultQueue: 5 })
    ).toThrow(TypeError);
    expect(() =>
      validateJobsConfig({ driver: "memory", concurrency: 0 })
    ).toThrow(TypeError);
    expect(() =>
      validateJobsConfig({ driver: "memory", concurrency: 1.5 })
    ).toThrow(TypeError);
  });

  test("rejects malformed scheduler fields", () => {
    expect(() =>
      validateJobsConfig({ driver: "memory", scheduler: "yes" })
    ).toThrow(TypeError);
    expect(() =>
      validateJobsConfig({
        driver: "memory",
        scheduler: { enabled: "yes" },
      })
    ).toThrow(TypeError);
    expect(() =>
      validateJobsConfig({ driver: "memory", scheduler: { tickMs: 0 } })
    ).toThrow(TypeError);
    expect(() =>
      validateJobsConfig({ driver: "memory", scheduler: { timezone: 7 } })
    ).toThrow(TypeError);
  });

  test("accepts per-queue connection priorities", () => {
    expect(() =>
      validateJobsConfig({
        driver: "memory",
        connections: { urgent: { priority: 100 }, default: {} },
      })
    ).not.toThrow();
  });

  test("rejects malformed connections", () => {
    expect(() =>
      validateJobsConfig({ driver: "memory", connections: "urgent" })
    ).toThrow(TypeError);
    expect(() =>
      validateJobsConfig({
        driver: "memory",
        connections: { urgent: "high" },
      })
    ).toThrow(TypeError);
    expect(() =>
      validateJobsConfig({
        driver: "memory",
        connections: { urgent: { priority: Number.NaN } },
      })
    ).toThrow(TypeError);
  });
});
