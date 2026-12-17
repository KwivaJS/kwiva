// Circuit breaker shared state: cache-backed coordination and CAPABILITY (ADR-0146).

import { describe, expect, test } from "bun:test";

import { Cache } from "../cache/cache";
import { runWithTenant } from "../context/tenant-als";
import { KwivaError } from "../errors";
import { createKeyvDriver } from "../store/keyv-adapter";
import { MemoryStore } from "../store/memory-driver";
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

function sharedOptions(
  cache: Cache,
  clock: { now: () => number }
): {
  threshold: number;
  resetMs: number;
  shared: "cache";
  cache: Cache;
  clock: () => number;
} {
  return {
    threshold: 1,
    resetMs: 1_000,
    shared: "cache",
    cache,
    clock: clock.now,
  };
}

const fail = (): Promise<never> => Promise.reject(new Error("downstream down"));

describe("circuitBreaker shared mode", () => {
  test("two breakers over one cache share the open state", async () => {
    const cache = new Cache(new MemoryStore());
    const clock = fakeClock();
    const a = circuitBreaker("api", sharedOptions(cache, clock));
    const b = circuitBreaker("api", sharedOptions(cache, clock));

    await expect(a.execute(fail)).rejects.toThrow("downstream down");
    expect(a.state).toBe("open");
    await expect(b.execute(async () => "ok")).rejects.toBeInstanceOf(
      CircuitOpenError
    );
    expect(b.state).toBe("open");
  });

  test("a half-open probe is claimed once across breakers", async () => {
    const cache = new Cache(new MemoryStore());
    const clock = fakeClock();
    const a = circuitBreaker("api", sharedOptions(cache, clock));
    const b = circuitBreaker("api", sharedOptions(cache, clock));
    await expect(a.execute(fail)).rejects.toThrow();
    clock.advance(1_000);

    let release!: () => void;
    const hanging = new Promise<void>((resolve) => {
      release = resolve;
    });
    let started!: () => void;
    const startedProbe = new Promise<void>((resolve) => {
      started = resolve;
    });
    const probe = a.execute(async () => {
      started();
      await hanging;
    });
    await startedProbe;

    await expect(b.execute(async () => "second")).rejects.toBeInstanceOf(
      CircuitOpenError
    );
    release();
    await probe;
    expect(a.state).toBe("closed");
  });

  test("reset clears the shared record", async () => {
    const cache = new Cache(new MemoryStore());
    const clock = fakeClock();
    const a = circuitBreaker("api", sharedOptions(cache, clock));
    const b = circuitBreaker("api", sharedOptions(cache, clock));
    await expect(a.execute(fail)).rejects.toThrow();
    await expect(b.execute(async () => "no")).rejects.toBeInstanceOf(
      CircuitOpenError
    );

    await a.reset();
    expect(await b.execute(async () => "ok")).toBe("ok");
  });

  test("the hook observes a transition made by another breaker", async () => {
    const cache = new Cache(new MemoryStore());
    const clock = fakeClock();
    const a = circuitBreaker("api", sharedOptions(cache, clock));
    const changes: BreakerStateChange[] = [];
    const b = circuitBreaker("api", {
      ...sharedOptions(cache, clock),
      onStateChange: (change) => changes.push(change),
    });

    await expect(a.execute(fail)).rejects.toThrow();
    await expect(b.execute(async () => "no")).rejects.toBeInstanceOf(
      CircuitOpenError
    );
    expect(changes.map((change) => `${change.from}->${change.to}`)).toEqual([
      "closed->open",
    ]);
  });

  test("shared records are tenant-qualified", async () => {
    const driver = new MemoryStore();
    const cache = new Cache(driver);
    const clock = fakeClock();
    const breaker = runWithTenant({ tenantId: "acme" }, () =>
      circuitBreaker("api", sharedOptions(cache, clock))
    );
    await expect(breaker.execute(fail)).rejects.toThrow();
    expect(await driver.keys()).toContain("kwiva:resilience:breaker:acme:api");
  });

  test("a driver without atomic primitives is rejected with CAPABILITY", async () => {
    const store = createKeyvDriver({ driver: "memory" }, "cache");
    try {
      const cache = new Cache(store);
      let caught: unknown;
      try {
        circuitBreaker("api", {
          threshold: 1,
          resetMs: 1_000,
          shared: "cache",
          cache,
        });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(KwivaError);
      expect((caught as KwivaError).code).toBe("CAPABILITY");
    } finally {
      await store.disconnect?.();
    }
  });
});
