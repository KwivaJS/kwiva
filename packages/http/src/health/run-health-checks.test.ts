// Health check factory + runner: isolation of failures, timeouts, and the
// context handed to checks.

import { describe, expect, test } from "bun:test";

import type { HttpContext } from "../pipeline/context";
import { defineHealthCheck } from "./define-health-check";
import { runHealthChecks } from "./run-health-checks";

describe("defineHealthCheck", () => {
  test("returns a health-check unit carrying the function", () => {
    const fn = async (): Promise<boolean> => true;
    const unit = defineHealthCheck(fn);
    expect(unit.kind).toBe("health-check");
    expect(unit.check).toBe(fn);
  });

  test("rejects a non-function", () => {
    expect(() => defineHealthCheck(undefined as never)).toThrow(TypeError);
  });
});

describe("runHealthChecks", () => {
  test("reports every check up", async () => {
    const report = await runHealthChecks({
      db: defineHealthCheck(async () => ({ ok: true })),
      cache: () => true,
    });
    expect(report.status).toBe("ok");
    expect(report.checks["db"]?.ok).toBe(true);
    expect(report.checks["cache"]?.ok).toBe(true);
    expect(report.checks["db"]?.ms).toBeGreaterThanOrEqual(0);
  });

  test("reports one down check with its detail", async () => {
    const report = await runHealthChecks({
      db: async () => ({ ok: false, detail: "connection refused" }),
      cache: async () => true,
    });
    expect(report.status).toBe("error");
    expect(report.checks["db"]).toMatchObject({
      ok: false,
      detail: "connection refused",
    });
    expect(report.checks["cache"]?.ok).toBe(true);
  });

  test("captures a thrown error as a failed check", async () => {
    const report = await runHealthChecks({
      boom: () => {
        throw new Error("kaboom");
      },
    });
    expect(report.status).toBe("error");
    expect(report.checks["boom"]?.ok).toBe(false);
    expect(report.checks["boom"]?.detail).toContain("kaboom");
  });

  test("times out a hung check and aborts its signal", async () => {
    let signal: AbortSignal | undefined;
    const started = performance.now();
    const report = await runHealthChecks(
      {
        hang: (ctx) => {
          signal = ctx?.signal;
          return new Promise<boolean>(() => undefined);
        },
      },
      { timeoutMs: 20 }
    );
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(report.status).toBe("error");
    expect(report.checks["hang"]?.ok).toBe(false);
    expect(report.checks["hang"]?.detail).toContain("timed out");
    expect(signal?.aborted).toBe(true);
  });

  test("rejects a non-positive timeout", async () => {
    await expect(runHealthChecks({}, { timeoutMs: 0 })).rejects.toThrow(
      TypeError
    );
  });

  test("hands the request context to checks when provided", async () => {
    const http = { request: new Request("http://localhost/") } as HttpContext;
    let seen: HttpContext | undefined;
    await runHealthChecks(
      {
        probe: (ctx) => {
          seen = ctx?.http;
          return true;
        },
      },
      { http }
    );
    expect(seen).toBe(http);
  });
});
