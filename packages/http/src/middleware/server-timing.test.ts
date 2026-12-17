import { describe, expect, test } from "bun:test";

import { serverTiming, timingFor } from "./server-timing";
import type { HttpContext } from "../pipeline/context";

function fakeCtx(): { ctx: HttpContext; staged: Record<string, string> } {
  const staged: Record<string, string> = {};
  const ctx = {
    request: new Request("http://localhost/"),
    header(name: string, value: string) {
      staged[name] = value;
    },
  } as unknown as HttpContext;
  return { ctx, staged };
}

describe("serverTiming", () => {
  test("stages a Server-Timing header with the middleware duration", async () => {
    const { ctx, staged } = fakeCtx();
    await serverTiming().step(ctx, () => "continued");
    expect(staged["Server-Timing"]).toMatch(/^middleware;dur=[\d.]+$/);
  });

  test("exposes a recorder that appends handler timings", async () => {
    const { ctx, staged } = fakeCtx();
    await serverTiming().step(ctx, () => {
      const timing = timingFor(ctx);
      expect(timing).toBeDefined();
      timing?.("db", 12.5);
      timing?.("cache", 1);
      return "continued";
    });
    const header = staged["Server-Timing"] ?? "";
    expect(header).toContain("middleware;dur=");
    expect(header).toContain("db;dur=12.5");
    expect(header).toContain("cache;dur=1");
    expect(header.split(", ").length).toBe(3);
  });

  test("sanitizes metric names and clamps bad durations", async () => {
    const { ctx, staged } = fakeCtx();
    await serverTiming().step(ctx, () => {
      timingFor(ctx)?.("db query", -5);
      timingFor(ctx)?.("", Number.NaN);
      return "continued";
    });
    const header = staged["Server-Timing"] ?? "";
    expect(header).toContain("db_query;dur=0");
    expect(header).toContain("timing;dur=0");
  });

  test("the accessor is undefined outside the middleware", () => {
    expect(timingFor({})).toBeUndefined();
  });
});
