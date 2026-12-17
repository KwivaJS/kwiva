// Circuit breaker: trip, fail fast, half-open probe, reset, hook (ADR-0146).

import { describe, expect, test } from "bun:test";

import { circuitBreaker, type BreakerStateChange } from "./breaker";
import { CircuitOpenError } from "./errors";

function fakeClock(start = 1_000) {
  let now = start;
  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

const fail = (): Promise<never> => Promise.reject(new Error("downstream down"));

describe("circuitBreaker", () => {
  test("trips open at the threshold and fails fast", async () => {
    const clock = fakeClock();
    const breaker = circuitBreaker("payments", {
      threshold: 2,
      resetMs: 5_000,
      clock: clock.now,
    });

    await expect(breaker.execute(fail)).rejects.toThrow("downstream down");
    expect(breaker.state).toBe("closed");
    await expect(breaker.execute(fail)).rejects.toThrow("downstream down");
    expect(breaker.state).toBe("open");

    await expect(breaker.execute(async () => "never")).rejects.toBeInstanceOf(
      CircuitOpenError
    );
    expect(breaker.stats()).toMatchObject({
      calls: 2,
      failed: 2,
      rejected: 1,
      state: "open",
    });
  });

  test("a success resets the consecutive failure count", async () => {
    const breaker = circuitBreaker("api", {
      threshold: 2,
      resetMs: 1_000,
      clock: fakeClock().now,
    });
    await expect(breaker.execute(fail)).rejects.toThrow();
    expect(await breaker.execute(async () => "ok")).toBe("ok");
    await expect(breaker.execute(fail)).rejects.toThrow();
    expect(breaker.state).toBe("closed");
  });

  test("an expired open state admits a probe; success closes", async () => {
    const clock = fakeClock();
    const breaker = circuitBreaker("api", {
      threshold: 1,
      resetMs: 1_000,
      clock: clock.now,
    });
    await expect(breaker.execute(fail)).rejects.toThrow();
    expect(breaker.state).toBe("open");

    clock.advance(999);
    await expect(breaker.execute(async () => "no")).rejects.toBeInstanceOf(
      CircuitOpenError
    );
    clock.advance(1);
    expect(await breaker.execute(async () => "ok")).toBe("ok");
    expect(breaker.state).toBe("closed");
  });

  test("a failed probe reopens for another reset window", async () => {
    const clock = fakeClock();
    const breaker = circuitBreaker("api", {
      threshold: 1,
      resetMs: 1_000,
      clock: clock.now,
    });
    await expect(breaker.execute(fail)).rejects.toThrow();
    clock.advance(1_000);
    await expect(breaker.execute(fail)).rejects.toThrow();
    expect(breaker.state).toBe("open");

    clock.advance(999);
    await expect(breaker.execute(async () => "x")).rejects.toBeInstanceOf(
      CircuitOpenError
    );
    clock.advance(1);
    expect(await breaker.execute(async () => "x")).toBe("x");
  });

  test("halfOpenLimit bounds concurrent probes", async () => {
    const clock = fakeClock();
    const breaker = circuitBreaker("api", {
      threshold: 1,
      resetMs: 1_000,
      halfOpenLimit: 1,
      clock: clock.now,
    });
    await expect(breaker.execute(fail)).rejects.toThrow();
    clock.advance(1_000);

    let release!: () => void;
    const hanging = new Promise<void>((resolve) => {
      release = resolve;
    });
    const probe = breaker.execute(() => hanging);
    await expect(breaker.execute(async () => "second")).rejects.toBeInstanceOf(
      CircuitOpenError
    );
    expect(breaker.state).toBe("half-open");
    release();
    await probe;
    expect(breaker.state).toBe("closed");
  });

  test("reset() forces the breaker closed", async () => {
    const clock = fakeClock();
    const breaker = circuitBreaker("api", {
      threshold: 1,
      resetMs: 60_000,
      clock: clock.now,
    });
    await expect(breaker.execute(fail)).rejects.toThrow();
    expect(breaker.state).toBe("open");
    await breaker.reset();
    expect(breaker.state).toBe("closed");
    expect(await breaker.execute(async () => "ok")).toBe("ok");
  });

  test("the state hook reports every transition", async () => {
    const clock = fakeClock();
    const changes: BreakerStateChange[] = [];
    const breaker = circuitBreaker("api", {
      threshold: 1,
      resetMs: 1_000,
      clock: clock.now,
      onStateChange: (change) => changes.push(change),
    });
    await expect(breaker.execute(fail)).rejects.toThrow();
    clock.advance(1_000);
    expect(await breaker.execute(async () => "ok")).toBe("ok");
    expect(changes.map((change) => `${change.from}->${change.to}`)).toEqual([
      "closed->open",
      "open->half-open",
      "half-open->closed",
    ]);
    expect(changes.every((change) => change.name === "api")).toBe(true);
  });

  test("invalid options are rejected", () => {
    expect(() => circuitBreaker("x", { threshold: 0, resetMs: 1 })).toThrow(
      /threshold/
    );
    expect(() => circuitBreaker("x", { threshold: 1, resetMs: 0 })).toThrow(
      /resetMs/
    );
    expect(() =>
      circuitBreaker("x", { threshold: 1, resetMs: 1, halfOpenLimit: 0 })
    ).toThrow(/halfOpenLimit/);
  });
});
