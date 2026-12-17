// Application runtime (Wave 2): the definition -> instance seam.
//
// `createApp` owns the lifecycle state machine, one provider runtime, the
// assembled modules and the app context. Nothing here depends on an HTTP
// engine: `request()` runs an in-process handler inside a request scope, which
// is what tests, SSR and background work need. Boot phases acquire resources
// through the lifecycle, so a failure disposes everything created so far.

import type { ConfigDefinition } from "../config/define-config";
import { loadConfig } from "../config/loader";
import type { AppContext, ServiceBag } from "../context/context";
import { createAppContext } from "../context/context";
import { runWithScope } from "../context/scope";
import { KwivaError } from "../errors/errors";
import { createLogger, type Logger } from "../logger/logger";

import { assembleModules } from "./assemble-modules";
import type { AppDefinition, Resolver } from "./define-app";
import type { UnitRegistry } from "./discover";
import {
  createLifecycle,
  type AppLifecycle,
  type AppState,
  type CloseReport,
  type LifecyclePhase,
} from "./lifecycle";
import { moduleContextBags } from "./modules/context";
import type { ModuleAssembly, ModuleScope } from "./modules/types";
import type { ProviderDefinition } from "./providers/define-provider";
import { resolveGraph, type ProviderModule } from "./providers/graph";
import {
  createProviderRuntime,
  overrideMap,
  type ProviderOverride,
  type ProviderRuntime,
} from "./providers/runtime";
import type { RequestScope } from "./providers/scope";

/**
 * In-process request handler. It runs inside `RuntimeScope` (see
 * `currentScope()`) and may resolve any provider from the request plan.
 */
export type AppRequestHandler = (
  request: Request,
  scope: RequestScope,
  app: AppContext
) => Response | Promise<Response>;

export interface AppOptions<S extends ServiceBag = ServiceBag> {
  /** App root (default `process.cwd()`). */
  readonly root?: string;
  /** Environment for config overrides. */
  readonly env?: Record<string, string | undefined>;
  /** Logger (default: error-level app logger). */
  readonly logger?: Logger;
  /** Root providers registered outside any module (visible app-wide). */
  readonly providers?: readonly ProviderDefinition<unknown>[];
  /** Extra provider visibility boundaries (assembled modules come first). */
  readonly providerModules?: readonly ProviderModule[];
  /** Typed test overrides; they win over every lifetime in every scope. */
  readonly overrides?: readonly ProviderOverride[];
  /** In-process request handler; the default answers 404. */
  readonly fetch?: AppRequestHandler;
  /** Roots of the per-request plan (default: every registered provider). */
  readonly requestProviders?: readonly ProviderDefinition<unknown>[];
  /** Extra boot phases, appended after the kernel's own phases. */
  readonly phases?: readonly LifecyclePhase[];
  /** Cleanup callbacks registered before boot (disposed last). */
  readonly disposers?: readonly (() => void | Promise<void>)[];
  /** Services bag placed on the app context (the legacy kernel fills it). */
  readonly services?: S;
}

export interface AppInstance<S extends ServiceBag = ServiceBag> {
  readonly definition: AppDefinition;
  readonly state: AppState;
  readonly logger: Logger;
  readonly services: S;
  /** Merged config (available after boot). */
  readonly config: ConfigDefinition;
  /** App-scoped kernel (available after boot). */
  readonly appCtx: AppContext<S>;
  /** Discovered unit registry (available after boot). */
  readonly registry: UnitRegistry;
  /** Enabled feature modules (available after boot). */
  readonly modules: readonly ModuleScope[];
  /** Provider ownership scope (available after boot). */
  readonly providers: ProviderRuntime;
  /** Idempotent: a ready instance returns itself. */
  boot(): Promise<this>;
  /** Run one in-process request; requires a booted instance. */
  request(input: Request | string, init?: RequestInit): Promise<Response>;
  /** Idempotent shutdown; never throws, aggregates disposal errors. */
  close(): Promise<CloseReport>;
  /** Alias of `close()` for kernel-shaped callers. */
  dispose(): Promise<CloseReport>;
}

/** Boot-created values, written by ordered phases and read by the instance. */
interface AppSlots {
  config?: ConfigDefinition;
  assembly?: ModuleAssembly;
  runtime?: ProviderRuntime;
  appCtx?: AppContext;
  requestRoots: readonly ProviderDefinition<unknown>[];
}

interface BootInputs {
  readonly root: string;
  readonly env: Record<string, string | undefined>;
  readonly logger: Logger;
  readonly services: ServiceBag;
}

/** Create an application instance. Does not boot or open any resource. */
export function createApp<S extends ServiceBag = ServiceBag>(
  definition: AppDefinition,
  options: AppOptions<S> = {}
): AppInstance<S> {
  const inputs: BootInputs = {
    root: options.root ?? process.cwd(),
    env: options.env ?? (process.env as Record<string, string | undefined>),
    logger: options.logger ?? createLogger({ level: "error" }),
    services: options.services ?? ({} as S),
  };
  const slots: AppSlots = { requestRoots: [] };
  const lifecycle = createLifecycle({
    phases: bootPhases(slots, definition, options, inputs),
    ...(options.disposers === undefined
      ? {}
      : { disposers: options.disposers }),
  });
  lifecycle.create();
  return appInstance(
    slots,
    lifecycle,
    definition,
    options,
    inputs.services as S,
    inputs.logger
  );
}

function bootPhases<S extends ServiceBag>(
  slots: AppSlots,
  definition: AppDefinition,
  options: AppOptions<S>,
  inputs: BootInputs
): LifecyclePhase[] {
  return [
    {
      name: "config",
      run: async () => {
        slots.config = await loadConfig("src/config", inputs.root, inputs.env);
      },
    },
    {
      name: "assemble",
      run: async () => {
        slots.assembly = await assembleModules(definition, inputs.root);
      },
    },
    { name: "providers", run: () => bootProviders(slots, definition, options) },
    { name: "context", run: () => bootContext(slots, definition, inputs) },
    ...(options.phases ?? []),
  ];
}

function bootProviders<S extends ServiceBag>(
  slots: AppSlots,
  definition: AppDefinition,
  options: AppOptions<S>
): () => Promise<void> {
  const roots = [...(definition.providers ?? []), ...(options.providers ?? [])];
  const providerModules = [
    ...(slots.assembly?.providerModules ?? []),
    ...(options.providerModules ?? []),
  ];
  const graph = resolveGraph(roots, providerModules);
  const runtime = createProviderRuntime({
    graph,
    overrides: overrideMap(options.overrides ?? []),
  });
  slots.runtime = runtime;
  slots.requestRoots =
    options.requestProviders ?? graph.nodes.map((node) => node.provider);
  return () => runtime.dispose();
}

function bootContext<S extends ServiceBag>(
  slots: AppSlots,
  definition: AppDefinition,
  inputs: BootInputs
): void {
  if (slots.config === undefined || slots.assembly === undefined) {
    throw new KwivaError("INTERNAL", "app context phase ran before assembly");
  }
  const bags = moduleContextBags(slots.assembly.modules);
  slots.appCtx = createAppContext<S>(
    slots.config,
    inputs.services as S,
    { ...definition.state, ...bags.state },
    { ...definition.decorate, ...bags.decorate },
    { ...resolverRecord(definition.resolve), ...resolverRecord(bags.resolve) },
    inputs.logger
  );
}

function requestHandler<S extends ServiceBag>(
  slots: AppSlots,
  lifecycle: AppLifecycle,
  options: AppOptions<S>
): (input: Request | string, init?: RequestInit) => Promise<Response> {
  return async (input, init) => {
    if (!isReady(lifecycle.state)) {
      throw new KwivaError(
        "INTERNAL",
        `app.request() requires a booted app (state: ${lifecycle.state})`
      );
    }
    const request = toRequest(input, init);
    const context = requireBooted(slots.appCtx, "app context");
    const scope = requireBooted(slots.runtime, "provider runtime").createScope(
      slots.requestRoots
    );
    try {
      return await runWithScope({ app: context, request }, () =>
        (options.fetch ?? notFound)(request, scope, context)
      );
    } finally {
      await scope.dispose();
    }
  };
}

function appInstance<S extends ServiceBag>(
  slots: AppSlots,
  lifecycle: AppLifecycle,
  definition: AppDefinition,
  options: AppOptions<S>,
  services: S,
  logger: Logger
): AppInstance<S> {
  const instance: AppInstance<S> = {
    definition,
    logger,
    services,
    get state(): AppState {
      return lifecycle.state;
    },
    get config(): ConfigDefinition {
      return requireBooted(slots.config, "config");
    },
    get appCtx(): AppContext<S> {
      return requireBooted(slots.appCtx, "app context") as AppContext<S>;
    },
    get registry(): UnitRegistry {
      return requireBooted(slots.assembly, "registry").registry;
    },
    get modules(): readonly ModuleScope[] {
      return requireBooted(slots.assembly, "modules").modules;
    },
    get providers(): ProviderRuntime {
      return requireBooted(slots.runtime, "provider runtime");
    },
    async boot(): Promise<AppInstance<S>> {
      if (isReady(lifecycle.state)) return instance;
      await lifecycle.boot();
      return instance;
    },
    request: requestHandler(slots, lifecycle, options),
    close: () => lifecycle.close(),
    dispose: () => lifecycle.close(),
  };
  return instance;
}

function isReady(state: AppState): boolean {
  return state === "Ready" || state === "Listening";
}

function requireBooted<T>(value: T | undefined, what: string): T {
  if (value === undefined) {
    throw new KwivaError(
      "INTERNAL",
      `app is not booted: ${what} is unavailable`
    );
  }
  return value;
}

function toRequest(input: Request | string, init?: RequestInit): Request {
  if (input instanceof Request) return input;
  const absolute = /^https?:\/\//.test(input);
  const path = input.startsWith("/") ? input : `/${input}`;
  return new Request(absolute ? input : `http://localhost${path}`, init);
}

function notFound(): Response {
  return new Response("Not Found", { status: 404 });
}

/** Convert declared `[name, resolver]` pairs into a context bag. */
function resolverRecord(
  entries: ReadonlyArray<[string, Resolver]> | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, resolver] of entries ?? []) out[name] = resolver;
  return out;
}
