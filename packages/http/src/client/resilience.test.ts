// Opt-in resilience wrappers around the outbound HTTP client (ADR-0146).

import { afterEach, describe, expect, test } from "bun:test";

import { bulkhead, circuitBreaker, CircuitOpenError } from "@kwivajs/core";

import { http } from "./http";
import { withBreaker, withBulkhead, withResilience } from "./resilience";

afterEach(() => {
  http.restore();
});

describe("http resilience wrappers", () => {
  test("withBreaker fails fast once the breaker is open", async () => {
    http.fake(() => {
      throw new Error("network down");
    });
    const breaker = circuitBreaker("outbound", {
      threshold: 1,
      resetMs: 60_000,
    });
    await expect(
      withBreaker(http("https://api.test/x").get(), breaker).json()
    ).rejects.toThrow("network down");
    expect(breaker.state).toBe("open");

    http.restore();
    http.fake(() => ({ status: 200, body: { ok: true } }));
    await expect(
      withBreaker(http("https://api.test/x").get(), breaker).json()
    ).rejects.toBeInstanceOf(CircuitOpenError);
    http.assertNothingSent();
  });

  test("chained options still reach the underlying request", async () => {
    http.fake((request) => ({ status: 200, body: { url: request.url } }));
    const breaker = circuitBreaker("outbound", {
      threshold: 1,
      resetMs: 1_000,
    });
    const data = await withBreaker(
      http("https://api.test/hello").get(),
      breaker
    )
      .withHeaders({ "x-test": "1" })
      .retry(1)
      .json<{ url: string }>();
    expect(data.url).toBe("https://api.test/hello");
    http.assertSent((request) => request.headers["x-test"] === "1");
  });

  test("withBulkhead runs terminal calls through the bulkhead", async () => {
    http.fake(() => ({ status: 200, body: { ok: true } }));
    const gate = bulkhead("http", { limit: 1 });
    expect(
      await withBulkhead(http("https://api.test/x").get(), gate).json()
    ).toEqual({ ok: true });
    expect(gate.stats()).toMatchObject({ completed: 1, active: 0 });
  });

  test("withResilience composes breaker and bulkhead", async () => {
    http.fake(() => ({ status: 200, body: { ok: true } }));
    const breaker = circuitBreaker("outbound", {
      threshold: 1,
      resetMs: 1_000,
    });
    const gate = bulkhead("http", { limit: 2, queue: 1 });
    const data = await withResilience(http("https://api.test/x").get(), {
      breaker,
      bulkhead: gate,
    }).json();
    expect(data).toEqual({ ok: true });
  });
});
