// Provider runtime (Wave 2 kernel).
//
// The app scope owns one ProviderRuntime: singletons are created lazily on
// first resolution and disposed in reverse creation order, while each request
// gets a RequestScope built from a cached plan that shares the app's
// singletons and overrides. Overrides are typed pairs (provider, value), so a
// test cannot replace a provider with an unrelated value.

import { KwivaError } from "../../errors/errors";
import { createResourceStack, type ResourceStack } from "../resources";

import type { ProviderDefinition } from "./define-provider";
import { providerName } from "./define-provider";
import type { RequestPlan, ResolvedGraph, ResolvedProviderNode } from "./graph";
import { MissingProviderError } from "./graph";
import { createRequestScope, type RequestScope } from "./scope";

const UNSET = Symbol("kwiva.runtime.unset");

/** One typed test override: `provider` resolves to `value`. */
export interface ProviderOverride<T = unknown> {
  readonly provider: ProviderDefinition<T>;
  readonly value: T;
}

/** Build an override pair; the value type is inferred from the provider. */
export function providerOverride<T>(
  provider: ProviderDefinition<T>,
  value: T
): ProviderOverride<T> {
  return { provider, value };
}

/** Normalize typed override pairs into the runtime map (duplicates throw). */
export function overrideMap(
  overrides: readonly ProviderOverride[]
): ReadonlyMap<ProviderDefinition<unknown>, unknown> {
  const map = new Map<ProviderDefinition<unknown>, unknown>();
  for (const override of overrides) {
    if (map.has(override.provider)) {
      throw new KwivaError(
        "INTERNAL",
        `provider "${providerName(override.provider)}" is overridden twice`
      );
    }
    map.set(override.provider, override.value);
  }
  return map;
}

export interface ProviderRuntimeOptions {
  readonly graph: ResolvedGraph;
  /** Test overrides; they win over every lifetime in every scope. */
  readonly overrides?: ReadonlyMap<ProviderDefinition<unknown>, unknown>;
}

/** App-scoped provider ownership: lazy singletons + per-request scopes. */
export interface ProviderRuntime {
  readonly graph: ResolvedGraph;
  /** Singletons instantiated so far. */
  readonly size: number;
  has(provider: ProviderDefinition<unknown>): boolean;
  /** Resolve an app-scoped provider (singleton or override). */
  resolve<T>(provider: ProviderDefinition<T>): T;
  /** The cached request plan for `roots`. */
  planFor(roots: readonly ProviderDefinition<unknown>[]): RequestPlan;
  /** A request scope sharing this runtime's singletons and overrides. */
  createScope(roots: readonly ProviderDefinition<unknown>[]): RequestScope;
  /** Dispose instantiated singletons in reverse creation order. */
  dispose(): Promise<void>;
}

interface RuntimeState {
  readonly graph: ResolvedGraph;
  readonly overrides:
    ReadonlyMap<ProviderDefinition<unknown>, unknown> | undefined;
  readonly values: unknown[];
  readonly resources: ResourceStack;
  readonly plans: RequestPlan[];
  readonly building: Set<number>;
  count: number;
  disposed: boolean;
}

/** Create the app-scoped provider runtime for a resolved graph. */
export function createProviderRuntime(
  options: ProviderRuntimeOptions
): ProviderRuntime {
  const state: RuntimeState = {
    graph: options.graph,
    overrides: options.overrides,
    values: new Array<unknown>(options.graph.nodes.length).fill(UNSET),
    resources: createResourceStack(),
    plans: [],
    building: new Set<number>(),
    count: 0,
    disposed: false,
  };

  return {
    graph: state.graph,
    get size(): number {
      return state.count;
    },
    has: (provider) => state.graph.byProvider.has(provider),
    resolve: <T>(provider: ProviderDefinition<T>): T =>
      resolveAppValue(state, provider),
    planFor: (roots) => cachedPlan(state, roots),
    createScope: (roots) => appRequestScope(state, roots),
    dispose: () => disposeRuntime(state),
  };
}

function resolveAppValue<T>(
  state: RuntimeState,
  provider: ProviderDefinition<T>
): T {
  assertUsable(state, providerName(provider));
  return valueOf(state, nodeOf(state, provider)) as T;
}

function nodeOf(
  state: RuntimeState,
  provider: ProviderDefinition<unknown>
): ResolvedProviderNode {
  const node = state.graph.byProvider.get(provider);
  if (node === undefined) throw new MissingProviderError(provider);
  return node;
}

function valueOf(state: RuntimeState, node: ResolvedProviderNode): unknown {
  const override = overrideFor(state, node.provider);
  if (override !== UNSET) return override;
  if (node.lifetime === "request") {
    throw new KwivaError(
      "INTERNAL",
      `provider "${node.name}" is request-scoped; resolve it from an app request scope`
    );
  }
  return instantiate(state, node);
}

function instantiate(state: RuntimeState, node: ResolvedProviderNode): unknown {
  assertUsable(state, node.name);
  if (node.lifetime === "singleton") {
    const existing = state.values[node.index];
    if (existing !== UNSET) return existing;
  }
  if (state.building.has(node.index)) {
    throw new KwivaError(
      "INTERNAL",
      `provider runtime re-entered provider "${node.name}"`
    );
  }
  state.building.add(node.index);
  try {
    const value = node.provider.use(dependencyValues(state, node));
    if (node.lifetime === "singleton") {
      state.values[node.index] = value;
      state.count += 1;
    }
    registerDisposal(state, node, value);
    return value;
  } finally {
    state.building.delete(node.index);
  }
}

function dependencyValues(
  state: RuntimeState,
  node: ResolvedProviderNode
): Record<string, unknown> {
  const deps: Record<string, unknown> = {};
  for (const [key, dependency] of Object.entries(node.provider.inject)) {
    deps[key] = valueOf(state, nodeOf(state, dependency));
  }
  return deps;
}

function registerDisposal(
  state: RuntimeState,
  node: ResolvedProviderNode,
  value: unknown
): void {
  const dispose = node.provider.dispose;
  if (dispose === undefined) return;
  const bound = dispose.bind(node.provider);
  state.resources.acquire(value, (resource) => bound(resource as never));
}

function overrideFor(
  state: RuntimeState,
  provider: ProviderDefinition<unknown>
): unknown {
  const overrides = state.overrides;
  if (overrides === undefined || !overrides.has(provider)) return UNSET;
  return overrides.get(provider);
}

function cachedPlan(
  state: RuntimeState,
  roots: readonly ProviderDefinition<unknown>[]
): RequestPlan {
  for (const plan of state.plans) {
    if (sameRoots(state.graph, plan, roots)) return plan;
  }
  const plan = state.graph.planFor(roots);
  state.plans.push(plan);
  return plan;
}

function sameRoots(
  graph: ResolvedGraph,
  plan: RequestPlan,
  roots: readonly ProviderDefinition<unknown>[]
): boolean {
  if (plan.roots.length !== roots.length) return false;
  return roots.every(
    (provider, index) =>
      graph.byProvider.get(provider)?.index === plan.roots[index]
  );
}

function appRequestScope(
  state: RuntimeState,
  roots: readonly ProviderDefinition<unknown>[]
): RequestScope {
  assertUsable(state, "<request>");
  return createRequestScope(cachedPlan(state, roots), {
    ...(state.overrides === undefined ? {} : { overrides: state.overrides }),
    resolveSingleton: (provider) => valueOf(state, nodeOf(state, provider)),
  });
}

function assertUsable(state: RuntimeState, name: string): void {
  if (state.disposed) {
    throw new KwivaError(
      "INTERNAL",
      `provider runtime is disposed; cannot resolve "${name}"`
    );
  }
}

async function disposeRuntime(state: RuntimeState): Promise<void> {
  if (state.disposed) return;
  state.disposed = true;
  await state.resources.disposeAll();
}
