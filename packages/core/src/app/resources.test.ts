// ResourceStack: reverse disposal, failure aggregation, idempotency.

import { describe, expect, test } from "bun:test";

import { createResourceStack } from "./resources";

describe("ResourceStack", () => {
  test("acquire returns the resource and tracks registered disposers", () => {
    const stack = createResourceStack();
    const resource = { id: 1 };
    expect(stack.acquire(resource, () => {})).toBe(resource);
    expect(stack.acquire({ id: 2 })).toEqual({ id: 2 });
    expect(stack.size).toBe(1);
    expect(stack.disposed).toBe(false);
  });

  test("disposeAll runs disposers in reverse acquisition order", async () => {
    const order: string[] = [];
    const stack = createResourceStack();
    stack.acquire("a", (value) => {
      order.push(value);
    });
    stack.acquire("b", (value) => {
      order.push(value);
    });
    stack.acquire("c", (value) => {
      order.push(value);
    });
    await stack.disposeAll();
    expect(order).toEqual(["c", "b", "a"]);
    expect(stack.disposed).toBe(true);
    expect(stack.size).toBe(0);
  });

  test("continues after failures and aggregates them", async () => {
    const order: string[] = [];
    const stack = createResourceStack();
    const first = new Error("first");
    const second = new Error("second");
    stack.acquire("a", () => {
      order.push("a");
    });
    stack.acquire("b", () => {
      order.push("b");
      throw first;
    });
    stack.acquire("c", async () => {
      order.push("c");
      await Promise.resolve();
      throw second;
    });

    let caught: unknown;
    try {
      await stack.disposeAll();
    } catch (error: unknown) {
      caught = error;
    }

    expect(order).toEqual(["c", "b", "a"]);
    expect(caught).toBeInstanceOf(AggregateError);
    expect((caught as AggregateError).errors).toEqual([second, first]);
  });

  test("is idempotent, including after a failed run", async () => {
    let calls = 0;
    const stack = createResourceStack();
    stack.acquire("a", () => {
      calls += 1;
      throw new Error("boom");
    });
    await expect(stack.disposeAll()).rejects.toBeInstanceOf(AggregateError);
    await stack.disposeAll();
    expect(calls).toBe(1);
  });

  test("awaits async disposers before resolving", async () => {
    const order: string[] = [];
    const stack = createResourceStack();
    stack.acquire("a", async () => {
      await Promise.resolve();
      order.push("a");
    });
    stack.acquire("b", async () => {
      await Promise.resolve();
      order.push("b");
    });
    await stack.disposeAll();
    expect(order).toEqual(["b", "a"]);
  });

  test("rejects acquisition after disposal", async () => {
    const stack = createResourceStack();
    await stack.disposeAll();
    expect(() => stack.acquire("late", () => {})).toThrow(
      /disposed ResourceStack/
    );
  });
});
