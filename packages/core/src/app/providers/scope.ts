// Request scope (Wave 1 kernel).
//
// A request scope is created from a precomputed plan: instantiation is
// array-indexed by graph node (no per-request map lookup by token), and every
// request-lifetime provider is memoized so it is built at most once per
// request. Singletons come from the app scope; transients are built per
// resolution. Everything the scope creates is disposed in reverse order.

import { KwivaError } from "../../errors/errors";
import { createResourceStack } from "../resources";

import type { ProviderDefinition } from "./define-provider";
import { providerName } from "./define-provider";
import type { RequestPlan, ResolvedProviderNode } from "./graph";
import { MissingProviderError } from "./graph";

const UNSET = Symbol("kwiva.request.unset");

export interface RequestScopeOptions {
  /** App-scope singleton values, by provider. */
  readonly singletons?: ReadonlyMap<ProviderDefinition<unknown>, unknown>;
  /**
   * Lazy singleton source from the owning app scope (preferred over a map:
   * the singleton is only created when a request actually needs it).
   */
  readonly resolveSingleton?: (
    provider: ProviderDefinition<unknown>
  ) => unknown;
  /** Test overrides, by provider; win over every lifetime. */
  readonly overrides?: ReadonlyMap<ProviderDefinition<unknown>, unknown>;
}

export interface RequestScope {
  /** Request-lifetime instances memoized so far. */
  readonly size: number;
  has(provider: ProviderDefinition<unknown>): boolean;
  resolve<T>(provider: ProviderDefinition<T>): T;
  /** Dispose created instances in reverse order; idempotent. */
  dispose(): Promise<void>;
}

/** Create a per-request instantiation scope from a boot-time plan. */
export function createRequestScope(
  plan: RequestPlan,
  options: RequestScopeOptions = {}
): RequestScope {
  const graph = plan.graph;
  const planned = new Set(plan.order);
  const values = new Array<unknown>(graph.nodes.length).fill(UNSET);
  const building = new Set<number>();
  const resources = createResourceStack();
  let memoized = 0;
  let disposed = false;

  const overrideFor = (provider: ProviderDefinition<unknown>): unknown => {
    const overrides = options.overrides;
    if (overrides !== undefined && overrides.has(provider)) {
      return overrides.get(provider);
    }
    return UNSET;
  };

  const ensureUsable = (node: ResolvedProviderNode): void =>
    ensureNodeUsable(node, disposed, planned);
  const singletonFor = (provider: ProviderDefinition<unknown>): unknown =>
    singletonOf(provider, options);

  const ctx: InstantiateContext = {
    graph,
    building,
    values,
    resources,
    ensureUsable,
    valueOf: (node) => valueOf(node),
    memoized: () => {
      memoized += 1;
    },
  };

  function valueOf(node: ResolvedProviderNode): unknown {
    const override = overrideFor(node.provider);
    if (override !== UNSET) return override;
    if (node.lifetime === "singleton") return singletonFor(node.provider);
    if (node.lifetime === "transient") return instantiateNode(ctx, node);
    const existing = values[node.index];
    if (existing !== UNSET) return existing;
    return instantiateNode(ctx, node);
  }

  return {
    get size(): number {
      return memoized;
    },
    has(provider): boolean {
      const node = graph.byProvider.get(provider);
      return node !== undefined && planned.has(node.index);
    },
    resolve<T>(provider: ProviderDefinition<T>): T {
      const node = graph.byProvider.get(provider);
      if (node === undefined) throw new MissingProviderError(provider);
      ensureUsable(node);
      return valueOf(node) as T;
    },
    async dispose(): Promise<void> {
      if (disposed) return;
      disposed = true;
      await resources.disposeAll();
    },
  };
}

interface InstantiateContext {
  readonly graph: RequestPlan["graph"];
  readonly building: Set<number>;
  readonly values: unknown[];
  readonly resources: ReturnType<typeof createResourceStack>;
  ensureUsable(node: ResolvedProviderNode): void;
  valueOf(node: ResolvedProviderNode): unknown;
  memoized(): void;
}

function instantiateNode(
  ctx: InstantiateContext,
  node: ResolvedProviderNode
): unknown {
  if (ctx.building.has(node.index)) {
    throw new KwivaError(
      "INTERNAL",
      `request scope re-entered provider "${node.name}"`
    );
  }
  ctx.building.add(node.index);
  try {
    const deps: Record<string, unknown> = {};
    for (const [key, dependency] of Object.entries(node.provider.inject)) {
      const dependencyNode = ctx.graph.byProvider.get(dependency);
      if (dependencyNode === undefined) {
        throw new MissingProviderError(dependency, node.provider);
      }
      ctx.ensureUsable(dependencyNode);
      deps[key] = ctx.valueOf(dependencyNode);
    }
    const value = node.provider.use(deps);
    if (node.lifetime === "request") {
      ctx.values[node.index] = value;
      ctx.memoized();
    }
    if (node.provider.dispose !== undefined) {
      const dispose = node.provider.dispose.bind(node.provider);
      ctx.resources.acquire(value, (resource) => dispose(resource));
    }
    return value;
  } finally {
    ctx.building.delete(node.index);
  }
}

function ensureNodeUsable(
  node: ResolvedProviderNode,
  disposed: boolean,
  planned: ReadonlySet<number>
): void {
  if (disposed) {
    throw new KwivaError(
      "INTERNAL",
      `request scope is disposed; cannot resolve "${node.name}"`
    );
  }
  if (!planned.has(node.index)) {
    throw new KwivaError(
      "INTERNAL",
      `provider "${node.name}" is not part of this request plan`
    );
  }
}

function singletonOf(
  provider: ProviderDefinition<unknown>,
  options: RequestScopeOptions
): unknown {
  const overrides = options.overrides;
  if (overrides !== undefined && overrides.has(provider)) {
    return overrides.get(provider);
  }
  if (options.singletons !== undefined && options.singletons.has(provider)) {
    return options.singletons.get(provider);
  }
  if (options.resolveSingleton !== undefined) {
    return options.resolveSingleton(provider);
  }
  throw new KwivaError(
    "INTERNAL",
    `singleton provider "${providerName(provider)}" has not been created by the app scope`
  );
}
