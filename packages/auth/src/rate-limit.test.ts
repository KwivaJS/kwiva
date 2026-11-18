// Rate limiting — fixed-window behavior.

import { describe, expect, test } from "bun:test";

import { createRateLimiter } from "./login/rate-limit";

describe("createRateLimiter", () => {
  test("allows up to max hits per window, then denies", () => {
    let now = 1_000;
    const limiter = createRateLimiter(() => now);
    const window = { max: 2, windowMs: 60_000 };
    expect(limiter.check("k", window)).toEqual({
      ok: true,
      remaining: 1,
      resetAt: 61_000,
    });
    expect(limiter.check("k", window)).toEqual({
      ok: true,
      remaining: 0,
      resetAt: 61_000,
    });
    expect(limiter.check("k", window).ok).toBe(false);
    expect(limiter.check("k", window).remaining).toBe(0);
  });

  test("the window resets after expiry", () => {
    let now = 1_000;
    const limiter = createRateLimiter(() => now);
    const window = { max: 1, windowMs: 1_000 };
    expect(limiter.check("k", window).ok).toBe(true);
    expect(limiter.check("k", window).ok).toBe(false);
    now = 2_001;
    expect(limiter.check("k", window).ok).toBe(true);
  });

  test("keys are independent; reset clears early", () => {
    const limiter = createRateLimiter();
    const window = { max: 1, windowMs: 60_000 };
    expect(limiter.check("a", window).ok).toBe(true);
    expect(limiter.check("b", window).ok).toBe(true);
    expect(limiter.check("a", window).ok).toBe(false);
    limiter.reset("a");
    expect(limiter.check("a", window).ok).toBe(true);
  });

  test("rejects degenerate windows", () => {
    const limiter = createRateLimiter();
    expect(() => limiter.check("k", { max: 0, windowMs: 1_000 })).toThrow(
      TypeError
    );
    expect(() => limiter.check("k", { max: 1, windowMs: 0 })).toThrow(
      TypeError
    );
  });
});
