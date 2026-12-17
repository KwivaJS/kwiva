// Provider runtime: lazy singletons, instance isolation, typed overrides,
// request scopes sharing app singletons, reverse disposal.

import { describe, expect, test } from "bun:test";

import { defineProvider } from "./define-provider";
import { resolveGraph } from "./graph";
import {
  createProviderRuntime,
  overrideMap,
  providerOverride,
} from "./runtime";

describe("createProviderRuntime", () => {
  test("singletons are lazy and built once", () => {
    let builds = 0;
    const Db = defineProvider({
      name: "Db",
      use: () => ({ id: (builds += 1) }),
    });
    const runtime = createProviderRuntime({ graph: resolveGraph([Db]) });

    expect(runtime.size).toBe(0);
    const first = runtime.resolve(Db);
    expect(runtime.resolve(Db)).toBe(first);
    expect(builds).toBe(1);
    expect(runtime.size).toBe(1);
    expect(runtime.has(Db)).toBe(true);
  });

  test("two runtimes in one process are isolated", () => {
    const Value = defineProvider({
      name: "Value",
      use: () => ({ tag: "real" }),
    });
    const graph = resolveGraph([Value]);
    const one = createProviderRuntime({
      graph,
      overrides: overrideMap([providerOverride(Value, { tag: "one" })]),
    });
    const two = createProviderRuntime({
      graph,
      overrides: overrideMap([providerOverride(Value, { tag: "two" })]),
    });

    expect(one.resolve(Value)).toEqual({ tag: "one" });
    expect(two.resolve(Value)).toEqual({ tag: "two" });
  });

  test("typed overrides win over the factory without building it", () => {
    let builds = 0;
    const Clock = defineProvider({
      name: "Clock",
      use: () => {
        builds += 1;
        return { now: 0 };
      },
    });
    const frozen = { now: 42 };
    const runtime = createProviderRuntime({
      graph: resolveGraph([Clock]),
      overrides: overrideMap([providerOverride(Clock, frozen)]),
    });

    expect(runtime.resolve(Clock)).toBe(frozen);
    expect(builds).toBe(0);
  });

  test("a singleton dependency is shared, not rebuilt", () => {
    const Db = defineProvider({ name: "Db", use: () => ({ rows: ["a"] }) });
    const Repo = defineProvider({
      name: "Repo",
      inject: { db: Db },
      use: ({ db }) => ({ db }),
    });
    const runtime = createProviderRuntime({
      graph: resolveGraph([Db, Repo]),
    });

    expect(runtime.resolve(Repo).db).toBe(runtime.resolve(Db));
  });

  test("request-scoped providers resolve only from a request scope", () => {
    const RequestValue = defineProvider({
      name: "RequestValue",
      lifetime: "request",
      use: () => ({}),
    });
    const runtime = createProviderRuntime({
      graph: resolveGraph([RequestValue]),
    });

    expect(() => runtime.resolve(RequestValue)).toThrow(/request-scoped/);
  });

  test("request scopes share app singletons and memoize request providers", async () => {
    let requestBuilds = 0;
    const Db = defineProvider({ name: "Db", use: () => ({ owner: "app" }) });
    const PerRequest = defineProvider({
      name: "PerRequest",
      lifetime: "request",
      inject: { db: Db },
      use: ({ db }) => ({ db, id: (requestBuilds += 1) }),
    });
    const runtime = createProviderRuntime({
      graph: resolveGraph([Db, PerRequest]),
    });

    const first = runtime.createScope([PerRequest]);
    const firstValue = first.resolve(PerRequest);
    expect(first.resolve(PerRequest)).toBe(firstValue);
    expect(firstValue.db).toBe(runtime.resolve(Db));
    await first.dispose();

    const second = runtime.createScope([PerRequest]);
    expect(second.resolve(PerRequest)).not.toBe(firstValue);
    expect(requestBuilds).toBe(2);
    await second.dispose();
  });

  test("plans are cached per root set", () => {
    const A = defineProvider({ name: "A", use: () => "a" });
    const B = defineProvider({ name: "B", use: () => "b" });
    const runtime = createProviderRuntime({ graph: resolveGraph([A, B]) });

    expect(runtime.planFor([A])).toBe(runtime.planFor([A]));
    expect(runtime.planFor([A])).not.toBe(runtime.planFor([B]));
  });

  test("disposes instantiated singletons in reverse order, idempotently", async () => {
    const order: string[] = [];
    const First = defineProvider({
      name: "First",
      use: () => "first",
      dispose: (value) => {
        order.push(value);
      },
    });
    const Second = defineProvider({
      name: "Second",
      inject: { first: First },
      use: ({ first }) => `second:${first}`,
      dispose: (value) => {
        order.push(value);
      },
    });
    const runtime = createProviderRuntime({
      graph: resolveGraph([First, Second]),
    });
    runtime.resolve(Second);

    await runtime.dispose();
    await runtime.dispose();

    expect(order).toEqual(["second:first", "first"]);
    expect(() => runtime.resolve(Second)).toThrow(/disposed/);
  });
});
