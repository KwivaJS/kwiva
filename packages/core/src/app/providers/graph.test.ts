// Provider graph: cycles with the full path, missing tokens, module visibility,
// topological plans, lifetime rules.

import { describe, expect, test } from "bun:test";

import type { ProviderDefinition } from "./define-provider";
import { defineProvider, providerName } from "./define-provider";
import {
  MissingProviderError,
  ProviderCycleError,
  ProviderLifetimeError,
  ProviderVisibilityError,
  resolveGraph,
} from "./graph";
import type { ProviderModule, ResolvedGraph } from "./graph";

function capture(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the call to throw");
}

function names(graph: ResolvedGraph, indexes: readonly number[]): string[] {
  return indexes.map((index) => graph.nodes[index]!.name);
}

/**
 * Late-bound definitions: `inject` is a plain record read at graph time, so a
 * cycle is expressible here even though eager consts cannot reference each
 * other. This is exactly the shape boot must reject.
 */
function cyclic(labels: string[]): ProviderDefinition<unknown>[] {
  const providers = labels.map((label) => ({
    kind: "provider" as const,
    lifetime: "singleton" as const,
    inject: {} as Record<string, ProviderDefinition<unknown>>,
    use: () => label,
    name: label,
  }));
  providers.forEach((provider, index) => {
    provider.inject["next"] = providers[(index + 1) % providers.length]!;
  });
  return providers;
}

describe("resolveGraph", () => {
  test("indexes providers and dependencies in declaration order", () => {
    const A = defineProvider({ name: "A", use: () => "a" });
    const B = defineProvider({
      name: "B",
      inject: { a: A },
      use: ({ a }) => `b:${a}`,
    });
    const graph = resolveGraph([A, B]);
    expect(graph.nodes.map((node) => node.name)).toEqual(["A", "B"]);
    expect(graph.nodeOf(A)?.index).toBe(0);
    expect(graph.nodeOf(B)?.dependencies).toEqual([0]);
    expect(graph.order).toEqual([0, 1]);
  });

  test("cycle error prints the full path A → B → C → A", () => {
    const providers = cyclic(["A", "B", "C"]);
    const error = capture(() => resolveGraph(providers));
    expect(error).toBeInstanceOf(ProviderCycleError);
    const cycle = error as ProviderCycleError;
    expect(cycle.path.map(providerName)).toEqual(["A", "B", "C"]);
    expect(cycle.message).toContain("A → B → C → A");
  });

  test("self-cycle prints A → A", () => {
    const providers = cyclic(["A"]);
    expect(() => resolveGraph(providers)).toThrow("A → A");
  });

  test("missing token names the provider and its owner", () => {
    const Ghost = defineProvider({ name: "Ghost", use: () => 1 });
    const Owner = defineProvider({
      name: "Owner",
      inject: { ghost: Ghost },
      use: () => 2,
    });
    const error = capture(() => resolveGraph([Owner]));
    expect(error).toBeInstanceOf(MissingProviderError);
    const missing = error as MissingProviderError;
    expect(missing.provider).toBe(Ghost);
    expect(missing.owner).toBe(Owner);
    expect(missing.message).toContain("Ghost");
    expect(missing.message).toContain("Owner");
  });

  test("duplicate registration is rejected", () => {
    const A = defineProvider({ name: "A", use: () => 1 });
    expect(() => resolveGraph([A, A])).toThrow(/registered twice/);
  });

  test("singleton depending on request scope is rejected", () => {
    const RequestValue = defineProvider({
      name: "RequestValue",
      lifetime: "request",
      use: () => 1,
    });
    const Singleton = defineProvider({
      name: "Singleton",
      inject: { request: RequestValue },
      use: () => 2,
    });
    const error = capture(() => resolveGraph([RequestValue, Singleton]));
    expect(error).toBeInstanceOf(ProviderLifetimeError);
    expect((error as Error).message).toContain("Singleton");
    expect((error as Error).message).toContain("RequestValue");
  });
});

describe("module visibility", () => {
  const Db = defineProvider({ name: "Db", use: () => ({}) });
  const Repo = defineProvider({
    name: "Repo",
    inject: { db: Db },
    use: () => ({}),
  });
  const Internal = defineProvider({ name: "Internal", use: () => ({}) });
  const dataModule: ProviderModule = {
    name: "data",
    providers: [Db, Repo, Internal],
    exports: [Db, Repo],
  };

  test("a module cannot inject a non-exported provider", () => {
    const Leaky = defineProvider({
      name: "Leaky",
      inject: { internal: Internal },
      use: () => ({}),
    });
    const billing: ProviderModule = {
      name: "billing",
      providers: [Leaky],
      imports: [dataModule],
    };
    const error = capture(() => resolveGraph([], [dataModule, billing]));
    expect(error).toBeInstanceOf(ProviderVisibilityError);
    const violation = error as ProviderVisibilityError;
    expect(violation.module).toBe("data");
    expect(providerName(violation.provider)).toBe("Internal");
    expect(providerName(violation.importer)).toBe("Leaky");
    expect(violation.importerModule).toBe("billing");
    expect(violation.message).toContain("data");
    expect(violation.message).toContain("Internal");
    expect(violation.message).toContain("Leaky");
  });

  test("an importer may inject an exported provider", () => {
    const Consumer = defineProvider({
      name: "Consumer",
      inject: { db: Db },
      use: () => ({}),
    });
    const billing: ProviderModule = {
      name: "billing",
      providers: [Consumer],
      imports: [dataModule],
    };
    const graph = resolveGraph([], [dataModule, billing]);
    expect(graph.nodeOf(Consumer)?.module).toBe("billing");
    expect(graph.nodeOf(Db)?.module).toBe("data");
  });

  test("a module cannot inject another module without importing it", () => {
    const Consumer = defineProvider({
      name: "Consumer",
      inject: { db: Db },
      use: () => ({}),
    });
    const billing: ProviderModule = { name: "billing", providers: [Consumer] };
    expect(() => resolveGraph([], [dataModule, billing])).toThrow(
      ProviderVisibilityError
    );
  });

  test("same-module dependencies are visible", () => {
    const graph = resolveGraph([], [dataModule]);
    expect(graph.nodeOf(Repo)?.dependencies).toEqual([graph.nodeOf(Db)!.index]);
  });

  test("root providers are implicitly exported to modules", () => {
    const Settings = defineProvider({ name: "Settings", use: () => ({}) });
    const Consumer = defineProvider({
      name: "Consumer",
      inject: { settings: Settings },
      use: () => ({}),
    });
    const billing: ProviderModule = { name: "billing", providers: [Consumer] };
    expect(() => resolveGraph([Settings], [billing])).not.toThrow();
  });
});

describe("planFor", () => {
  test("includes only the dependency closure, dependencies first", () => {
    const A = defineProvider({ name: "A", use: () => "a" });
    const B = defineProvider({ name: "B", inject: { a: A }, use: () => "b" });
    const C = defineProvider({ name: "C", inject: { b: B }, use: () => "c" });
    const D = defineProvider({ name: "D", use: () => "d" });
    const graph = resolveGraph([A, B, C, D]);
    const plan = graph.planFor([C]);
    expect(plan.graph).toBe(graph);
    expect(names(graph, plan.order)).toEqual(["A", "B", "C"]);
    expect(plan.roots).toEqual([graph.nodeOf(C)!.index]);
  });

  test("an unknown root is a missing provider", () => {
    const A = defineProvider({ name: "A", use: () => "a" });
    const Other = defineProvider({ name: "Other", use: () => "other" });
    const graph = resolveGraph([A]);
    expect(() => graph.planFor([Other])).toThrow(MissingProviderError);
  });
});
