import { describe, expect, test } from "bun:test";

import { DEFAULT_RETRY_POLICY, retryDelay } from "./work";

describe("shared work contracts", () => {
  test("computes fixed and exponential delays with a cap", () => {
    expect(
      retryDelay({ maxAttempts: 3, delayMs: 100, backoff: "fixed" }, 2, () => 0)
    ).toBe(100);
    expect(
      retryDelay(
        { ...DEFAULT_RETRY_POLICY, delayMs: 100, jitter: false },
        4,
        () => 0
      )
    ).toBe(800);
    expect(
      retryDelay(
        {
          maxAttempts: 5,
          delayMs: 100,
          backoff: "exponential",
          maxDelayMs: 150,
          jitter: false,
        },
        5,
        () => 0
      )
    ).toBe(150);
  });

  test("applies deterministic jitter", () => {
    expect(
      retryDelay(
        { maxAttempts: 2, delayMs: 100, backoff: "fixed", jitter: true },
        2,
        () => 1
      )
    ).toBe(100);
  });
});
