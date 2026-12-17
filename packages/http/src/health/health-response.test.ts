// healthResponse: liveness is dependency-free, readiness maps the aggregate
// report to 200/503.

import { describe, expect, test } from "bun:test";

import { healthResponse, livenessResponse } from "./health-response";

interface ReportBody {
  status: string;
  checks: Record<string, { ok: boolean; detail?: string }>;
}

describe("healthResponse", () => {
  test("liveness answers 200 without touching any check", async () => {
    let calls = 0;
    const response = await healthResponse(
      {
        db: () => {
          calls += 1;
          throw new Error("must not run");
        },
      },
      { mode: "live" }
    );
    expect(calls).toBe(0);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  test("readiness answers 200 when every check is up", async () => {
    const response = await healthResponse({ db: async () => true });
    expect(response.status).toBe(200);
    const body = (await response.json()) as ReportBody;
    expect(body.status).toBe("ok");
    expect(body.checks["db"]?.ok).toBe(true);
  });

  test("readiness answers 503 when a check is down", async () => {
    const response = await healthResponse(
      { db: () => ({ ok: false, detail: "down" }) },
      { timeoutMs: 100 }
    );
    expect(response.status).toBe(503);
    const body = (await response.json()) as ReportBody;
    expect(body.status).toBe("error");
    expect(body.checks["db"]?.detail).toBe("down");
  });

  test("readiness honours a custom error status", async () => {
    const response = await healthResponse(
      { db: () => false },
      { errorStatus: 500 }
    );
    expect(response.status).toBe(500);
  });

  test("livenessResponse is plain ok JSON", async () => {
    const response = livenessResponse();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });
});
