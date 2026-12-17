import { describe, expect, spyOn, test } from "bun:test";

import { timeout } from "./timeout";
import type { HttpContext } from "../pipeline/context";

const ctx = {} as HttpContext;

function never(): Promise<unknown> {
  return new Promise(() => undefined);
}

describe("timeout", () => {
  test("passes the downstream result through when it settles first", async () => {
    const result = await timeout(50).step(ctx, () => "continued");
    expect(result).toBe("continued");
  });

  test("answers 504 when the downstream work outlives the deadline", async () => {
    const result = await timeout(5).step(ctx, never);
    expect(result).toBeInstanceOf(Response);
    const response = result as Response;
    expect(response.status).toBe(504);
    expect(await response.text()).toBe("Request Timeout");
  });

  test("honours custom status and message", async () => {
    const result = await timeout(5, {
      status: 408,
      message: "too slow",
    }).step(ctx, never);
    const response = result as Response;
    expect(response.status).toBe(408);
    expect(await response.text()).toBe("too slow");
  });

  test("clears the timer once the work settles", async () => {
    const clear = spyOn(globalThis, "clearTimeout");
    try {
      await timeout(50).step(ctx, () => "continued");
      expect(clear).toHaveBeenCalled();
    } finally {
      clear.mockRestore();
    }
  });

  test("absorbs a rejection that lands after the timeout", async () => {
    let rejectLate: (error: Error) => void = () => undefined;
    const late = new Promise((_resolve, reject) => {
      rejectLate = reject;
    });
    const result = await timeout(5).step(ctx, () => late);
    expect((result as Response).status).toBe(504);
    rejectLate(new Error("late failure"));
    // Give the rejection a chance to surface as unhandled (it must not).
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
});
