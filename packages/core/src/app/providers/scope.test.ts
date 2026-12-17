// Request scope: array-indexed instantiation, per-request memoization,
// lifetime handling and reverse disposal.

import { describe, expect, test } from "bun:test";

import { defineProvider } from "./define-provider";
import { resolveGraph } from "./graph";
import { createRequestScope } from "./scope";

describe("createRequestScope", () => {
  test("memoizes request-lifetime providers per scope", () => {
    let builds = 0;
    const Clock = defineProvider({
      name: "Clock",
      lifetime: "request",
      use: () => {
        builds += 1;
        return { id: builds };
      },
    });
    const graph = resolveGraph([Clock]);
    const scope = createRequestScope(graph.planFor([Clock]));

    const first = scope.resolve(Clock);
    const second = scope.resolve(Clock);

    expect(first).toBe(second);
    expect(builds).toBe(1);
    expect(scope.size).toBe(1);
  });

  test("separate request scopes get separate instances", () => {
    let builds = 0;
    const Clock = defineProvider({
      name: "Clock",
      lifetime: "request",
      use: () => ({ id: ++builds }),
    });
    const graph = resolveGraph([Clock]);
    const plan = graph.planFor([Clock]);

    expect(createRequestScope(plan).resolve(Clock)).not.toBe(
      createRequestScope(plan).resolve(Clock)
    );
    expect(builds).toBe(2);
  });

  test("a shared dependency is built once for two request consumers", () => {
    let dbBuilds = 0;
    const Db = defineProvider({
      name: "Db",
      lifetime: "request",
      use: () => {
        dbBuilds += 1;
        return { tag: "db" };
      },
    });
    const B = defineProvider({
      name: "B",
      lifetime: "request",
      inject: { db: Db },
      use: ({ db }) => ({ db }),
    });
    const C = defineProvider({
      name: "C",
      lifetime: "request",
      inject: { db: Db },
      use: ({ db }) => ({ db }),
    });
    const graph = resolveGraph([Db, B, C]);
    const scope = createRequestScope(graph.planFor([B, C]));

    expect(scope.resolve(B).db).toBe(scope.resolve(C).db);
    expect(dbBuilds).toBe(1);
  });

  test("singletons come from the app scope, never from the request", () => {
    const Db = defineProvider({
      name: "Db",
      lifetime: "singleton",
      use: () => ({ owner: "request" }),
    });
    const Repo = defineProvider({
      name: "Repo",
      lifetime: "request",
      inject: { db: Db },
      use: ({ db }) => ({ db }),
    });
    const graph = resolveGraph([Db, Repo]);
    const plan = graph.planFor([Repo]);
    const singleton = { owner: "app" };

    const scope = createRequestScope(plan, {
      singletons: new Map([[Db, singleton]]),
    });
    expect(scope.resolve(Repo).db).toBe(singleton);
    expect(() => createRequestScope(plan).resolve(Repo)).toThrow(
      /has not been created by the app scope/
    );
  });

  test("transients are built per resolution", () => {
    let builds = 0;
    const Helper = defineProvider({
      name: "Helper",
      lifetime: "transient",
      use: () => ({ id: ++builds }),
    });
    const graph = resolveGraph([Helper]);
    const scope = createRequestScope(graph.planFor([Helper]));

    expect(scope.resolve(Helper)).not.toBe(scope.resolve(Helper));
    expect(builds).toBe(2);
    expect(scope.size).toBe(0);
  });

  test("overrides win over the factory for any lifetime", () => {
    let builds = 0;
    const Clock = defineProvider({
      name: "Clock",
      lifetime: "request",
      use: () => {
        builds += 1;
        return { real: true };
      },
    });
    const graph = resolveGraph([Clock]);
    const fake = { real: false };
    const scope = createRequestScope(graph.planFor([Clock]), {
      overrides: new Map([[Clock, fake]]),
    });

    expect(scope.resolve(Clock)).toBe(fake);
    expect(builds).toBe(0);
  });

  test("rejects providers outside the plan", () => {
    const Planned = defineProvider({ name: "Planned", use: () => 1 });
    const Other = defineProvider({ name: "Other", use: () => 2 });
    const graph = resolveGraph([Planned, Other]);
    const scope = createRequestScope(graph.planFor([Planned]));

    expect(scope.has(Planned)).toBe(true);
    expect(scope.has(Other)).toBe(false);
    expect(() => scope.resolve(Other)).toThrow(/not part of this request plan/);
  });

  test("rejects unknown tokens", () => {
    const Known = defineProvider({ name: "Known", use: () => 1 });
    const Unknown = defineProvider({ name: "Unknown", use: () => 2 });
    const graph = resolveGraph([Known]);
    const scope = createRequestScope(graph.planFor([Known]));
    expect(() => scope.resolve(Unknown)).toThrow(/not registered/);
  });

  test("disposes created instances in reverse order, idempotently", async () => {
    const order: string[] = [];
    const First = defineProvider({
      name: "First",
      lifetime: "request",
      use: () => "first",
      dispose: (value) => {
        order.push(`dispose:${value}`);
      },
    });
    const Second = defineProvider({
      name: "Second",
      lifetime: "request",
      inject: { first: First },
      use: ({ first }) => `second:${first}`,
      dispose: async (value) => {
        await Promise.resolve();
        order.push(`dispose:${value}`);
      },
    });
    const graph = resolveGraph([First, Second]);
    const scope = createRequestScope(graph.planFor([Second]));

    scope.resolve(Second);
    await scope.dispose();
    await scope.dispose();

    expect(order).toEqual(["dispose:second:first", "dispose:first"]);
    expect(() => scope.resolve(Second)).toThrow(/disposed/);
  });

  test("aggregates disposal failures after running every disposer", async () => {
    const ran: string[] = [];
    const First = defineProvider({
      name: "First",
      lifetime: "request",
      use: () => "first",
      dispose: () => {
        ran.push("first");
      },
    });
    const Second = defineProvider({
      name: "Second",
      lifetime: "request",
      inject: { first: First },
      use: () => "second",
      dispose: () => {
        ran.push("second");
        throw new Error("second failed");
      },
    });
    const graph = resolveGraph([First, Second]);
    const scope = createRequestScope(graph.planFor([Second]));
    scope.resolve(Second);

    await expect(scope.dispose()).rejects.toBeInstanceOf(AggregateError);
    expect(ran).toEqual(["second", "first"]);
  });
});
