// Provider graph resolution (Wave 1 kernel).
//
// Turns provider definitions into an immutable, indexed graph: every provider
// gets an index and dependency indexes. Boot fails with the full cycle path, a
// missing token (naming owner), a module-visibility violation (naming module,
// provider and importer), or a singleton that depends on request scope.

import { KwivaError } from "../../errors/errors";

import type { Lifetime, ProviderDefinition } from "./define-provider";
import { providerName } from "./define-provider";

/** A module boundary for provider visibility. */
export interface ProviderModule {
  readonly name: string;
  readonly providers: readonly ProviderDefinition<unknown>[];
  /** The only providers importers may resolve (default: none). */
  readonly exports?: readonly ProviderDefinition<unknown>[];
  readonly imports?: readonly ProviderModule[];
}

/** One indexed provider in the resolved graph. */
export interface ResolvedProviderNode {
  readonly index: number;
  readonly provider: ProviderDefinition<unknown>;
  readonly name: string;
  readonly lifetime: Lifetime;
  readonly dependencies: readonly number[];
  /** Owning module name; absent for root providers (implicitly exported). */
  readonly module?: string;
}

/** A precomputed request instantiation plan (array-indexed, deps first). */
export interface RequestPlan {
  readonly graph: ResolvedGraph;
  /** Root provider indexes the plan was built for. */
  readonly roots: readonly number[];
  /** Graph indexes to instantiate, dependencies before dependents. */
  readonly order: readonly number[];
}

export interface ResolvedGraph {
  readonly nodes: readonly ResolvedProviderNode[];
  /** Global topological order: dependencies before dependents. */
  readonly order: readonly number[];
  readonly byProvider: ReadonlyMap<
    ProviderDefinition<unknown>,
    ResolvedProviderNode
  >;
  nodeOf(
    provider: ProviderDefinition<unknown>
  ): ResolvedProviderNode | undefined;
  /** Dependency closure for `roots`, topologically ordered. */
  planFor(roots: readonly ProviderDefinition<unknown>[]): RequestPlan;
}

/** Full dependency path, e.g. `A → B → C → A`. */
export class ProviderCycleError extends KwivaError {
  readonly path: readonly ProviderDefinition<unknown>[];

  constructor(path: readonly ProviderDefinition<unknown>[]) {
    const names = [...path, path[0]]
      .filter(
        (entry): entry is ProviderDefinition<unknown> => entry !== undefined
      )
      .map(providerName);
    super("INTERNAL", `provider dependency cycle: ${names.join(" → ")}`);
    this.name = "ProviderCycleError";
    this.path = Object.freeze([...path]);
  }
}

/** An injected token that is not registered anywhere. */
export class MissingProviderError extends KwivaError {
  readonly provider: ProviderDefinition<unknown>;
  readonly owner?: ProviderDefinition<unknown>;

  constructor(
    provider: ProviderDefinition<unknown>,
    owner?: ProviderDefinition<unknown>
  ) {
    super(
      "INTERNAL",
      owner === undefined
        ? `provider "${providerName(provider)}" is not registered`
        : `provider "${providerName(provider)}" injected by "${providerName(owner)}" is not registered`
    );
    this.name = "MissingProviderError";
    this.provider = provider;
    if (owner !== undefined) this.owner = owner;
  }
}

export interface VisibilityViolation {
  readonly module: string;
  readonly provider: ProviderDefinition<unknown>;
  readonly importer: ProviderDefinition<unknown>;
  readonly importerModule: string;
}

/** A provider injected across a module boundary it cannot see. */
export class ProviderVisibilityError extends KwivaError {
  readonly module: string;
  readonly provider: ProviderDefinition<unknown>;
  readonly importer: ProviderDefinition<unknown>;
  readonly importerModule: string;

  constructor(violation: VisibilityViolation) {
    super(
      "INTERNAL",
      `provider "${providerName(violation.provider)}" from module "${violation.module}" is not visible to module "${violation.importerModule}" (importer: "${providerName(violation.importer)}")`
    );
    this.name = "ProviderVisibilityError";
    this.module = violation.module;
    this.provider = violation.provider;
    this.importer = violation.importer;
    this.importerModule = violation.importerModule;
  }
}

/** A singleton that (transitively) holds request-scoped state. */
export class ProviderLifetimeError extends KwivaError {
  constructor(
    singleton: ProviderDefinition<unknown>,
    request: ProviderDefinition<unknown>
  ) {
    super(
      "INTERNAL",
      `singleton provider "${providerName(singleton)}" depends on request-scoped provider "${providerName(request)}"`
    );
    this.name = "ProviderLifetimeError";
  }
}

interface Registration {
  readonly provider: ProviderDefinition<unknown>;
  readonly module?: string;
}

interface ModuleInfo {
  readonly name: string;
  readonly exports: Set<ProviderDefinition<unknown>>;
  readonly imports: Set<string>;
}

/**
 * Resolve the provider graph. Root providers are implicitly exported and
 * visible everywhere; module providers are visible inside their module and to
 * importers of the module that exports them.
 */
export function resolveGraph(
  root: readonly ProviderDefinition<unknown>[],
  modules: readonly ProviderModule[] = []
): ResolvedGraph {
  const infos = moduleInfos(modules);
  const registry = buildRegistry(root, modules);
  const { nodes, byProvider } = buildNodes(registry, infos);
  const order = topologicalOrder(nodes);
  assertLifetimes(nodes, order);

  const graph: ResolvedGraph = {
    nodes,
    order,
    byProvider,
    nodeOf(provider) {
      return byProvider.get(provider);
    },
    planFor(roots) {
      return createPlan(graph, roots);
    },
  };
  return graph;
}

function moduleInfos(
  modules: readonly ProviderModule[]
): Map<string, ModuleInfo> {
  const infos = new Map<string, ModuleInfo>();
  for (const module of modules) {
    if (infos.has(module.name)) {
      throw new KwivaError(
        "INTERNAL",
        `provider module "${module.name}" is registered twice`
      );
    }
    infos.set(module.name, {
      name: module.name,
      exports: new Set(module.exports ?? []),
      imports: new Set((module.imports ?? []).map((entry) => entry.name)),
    });
  }
  return infos;
}

function buildRegistry(
  root: readonly ProviderDefinition<unknown>[],
  modules: readonly ProviderModule[]
): Map<ProviderDefinition<unknown>, Registration> {
  const registry = new Map<ProviderDefinition<unknown>, Registration>();
  for (const provider of root) register(registry, provider, undefined);
  for (const module of modules) {
    for (const provider of module.providers) {
      register(registry, provider, module.name);
    }
  }
  return registry;
}

function register(
  registry: Map<ProviderDefinition<unknown>, Registration>,
  provider: ProviderDefinition<unknown>,
  module: string | undefined
): void {
  const existing = registry.get(provider);
  if (existing !== undefined) {
    throw new KwivaError(
      "INTERNAL",
      `provider "${providerName(provider)}" is registered twice ("${existing.module ?? "root"}" and "${module ?? "root"}")`
    );
  }
  registry.set(provider, { provider, module });
}

interface Owner {
  readonly provider: ProviderDefinition<unknown>;
  readonly module?: string;
}

function buildNodes(
  registry: Map<ProviderDefinition<unknown>, Registration>,
  infos: Map<string, ModuleInfo>
): {
  nodes: ResolvedProviderNode[];
  byProvider: Map<ProviderDefinition<unknown>, ResolvedProviderNode>;
} {
  const registrations = [...registry.values()];
  const index = new Map<ProviderDefinition<unknown>, number>();
  registrations.forEach((registration, position) => {
    index.set(registration.provider, position);
  });

  const byProvider = new Map<
    ProviderDefinition<unknown>,
    ResolvedProviderNode
  >();
  const nodes = registrations.map((registration, position) => {
    const owner: Owner = {
      provider: registration.provider,
      ...(registration.module === undefined
        ? {}
        : { module: registration.module }),
    };
    const node: ResolvedProviderNode = {
      index: position,
      provider: registration.provider,
      name: providerName(registration.provider),
      lifetime: registration.provider.lifetime,
      dependencies: Object.values(registration.provider.inject).map(
        (dependency) =>
          dependencyIndex(dependency, owner, registry, index, infos)
      ),
      ...(registration.module === undefined
        ? {}
        : { module: registration.module }),
    };
    byProvider.set(registration.provider, node);
    return node;
  });
  return { nodes, byProvider };
}

function dependencyIndex(
  dependency: ProviderDefinition<unknown>,
  owner: Owner,
  registry: Map<ProviderDefinition<unknown>, Registration>,
  index: Map<ProviderDefinition<unknown>, number>,
  infos: Map<string, ModuleInfo>
): number {
  const registration = registry.get(dependency);
  if (registration === undefined) {
    throw new MissingProviderError(dependency, owner.provider);
  }
  assertVisible(owner, registration, infos);
  return index.get(dependency) as number;
}

function assertVisible(
  importer: Owner,
  target: Registration,
  infos: Map<string, ModuleInfo>
): void {
  const targetModule = target.module;
  if (targetModule === undefined) return;
  const importerModule = importer.module;
  if (importerModule === undefined || importerModule === targetModule) return;

  const imported =
    infos.get(importerModule)?.imports.has(targetModule) ?? false;
  const exported =
    infos.get(targetModule)?.exports.has(target.provider) ?? false;
  if (imported && exported) return;

  throw new ProviderVisibilityError({
    module: targetModule,
    provider: target.provider,
    importer: importer.provider,
    importerModule,
  });
}

function topologicalOrder(
  nodes: readonly ResolvedProviderNode[]
): readonly number[] {
  const state = new Array<number>(nodes.length).fill(0); // 0 new, 1 visiting, 2 done
  const order: number[] = [];
  const stack: number[] = [];

  const visit = (index: number): void => {
    const status = state[index];
    if (status === 2) return;
    if (status === 1) {
      const start = stack.indexOf(index);
      throw new ProviderCycleError(
        stack
          .slice(start)
          .map((entry) => (nodes[entry] as ResolvedProviderNode).provider)
      );
    }
    state[index] = 1;
    stack.push(index);
    for (const dependency of (nodes[index] as ResolvedProviderNode)
      .dependencies) {
      visit(dependency);
    }
    stack.pop();
    state[index] = 2;
    order.push(index);
  };

  for (let index = 0; index < nodes.length; index += 1) visit(index);
  return order;
}

function assertLifetimes(
  nodes: readonly ResolvedProviderNode[],
  order: readonly number[]
): void {
  const requestSource = new Array<number | undefined>(nodes.length);
  for (const index of order) {
    const node = nodes[index] as ResolvedProviderNode;
    const own = node.lifetime === "request" ? index : undefined;
    const fromDependency = node.dependencies
      .map((dependency) => requestSource[dependency])
      .find((source) => source !== undefined);
    const source = own ?? fromDependency;
    requestSource[index] = source;
    if (node.lifetime === "singleton" && source !== undefined) {
      throw new ProviderLifetimeError(
        node.provider,
        (nodes[source] as ResolvedProviderNode).provider
      );
    }
  }
}

function createPlan(
  graph: ResolvedGraph,
  roots: readonly ProviderDefinition<unknown>[]
): RequestPlan {
  const { nodes, byProvider, order } = graph;
  const rootIndices = roots.map((root) => {
    const node = byProvider.get(root);
    if (node === undefined) throw new MissingProviderError(root);
    return node.index;
  });

  const needed = new Set<number>();
  const visit = (index: number): void => {
    if (needed.has(index)) return;
    needed.add(index);
    for (const dependency of (nodes[index] as ResolvedProviderNode)
      .dependencies) {
      visit(dependency);
    }
  };
  for (const index of rootIndices) visit(index);

  return {
    graph,
    roots: rootIndices,
    order: order.filter((index) => needed.has(index)),
  };
}
