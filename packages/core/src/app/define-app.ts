// defineApp — application definition (ADR-0013, ADR-0014).
//
// `defineApp` returns an `AppDefinition` record (not the running server).
// Discovery and assembly live in `./discover` and `./assemble`; the unit
// interfaces below are the opaque registration seams owned by the defining
// packages.

import type { AppContext, RequestContext } from "../context/context";

import type { ProviderDefinition } from "./providers/define-provider";

// ---------------------------------------------------------------------------
// Unit definitions — opaque registration seams owned by the defining packages
// (models/services → data, controllers/middleware → http, pages → ui, …).
// They are non-empty structural types (ADR-0139 D3): `object` accepts any
// factory-produced unit but rejects primitives, which an empty interface
// cannot. Later milestones add fields additively.
// ---------------------------------------------------------------------------

/** Opaque registration seam for discovered models (the frozen contract for
 *  the compiled shape lives in `model-ir.ts` as `ModelDefinition`). */
export type ModelUnit = object;
export type ServiceDefinition = object;
export type PolicyDefinition = object;
export type ControllerDefinition = object;
export type MiddlewareDefinition = object;
export type JobDefinition = object;
export type EventDefinition = object;
export type ListenerDefinition = object;
export type TaskDefinition = object;
export type WorkflowDefinition = object;
/** Opaque seam for app feature modules (ADR-0108); `defineModule` lives in
 *  this package's `app/modules` domain and produces the typed definition. */
export type ModuleUnit = object;
/** Opaque seam for Panel descriptors owned by `@kwivajs/panel`. */
export type PanelUnit = object;
/** Opaque seam for health checks owned by `@kwivajs/http`. */
export type HealthCheckUnit = object;
/** Opaque seam for notification definitions owned by `@kwivajs/notifications`. */
export type NotificationUnit = object;
export type { CommandDefinition } from "../command/define-command";
import type { CommandDefinition } from "../command/define-command";

/** Page definition seam (ADR-0014): an explicit `path` wins over derivation. */
export interface PageDefinition {
  path?: string;
}

/** A macro is a function in `@kwivajs/http`; core keeps the seam structural. */
export type MacroDefinition = object;

/** Per-request resolver: pairs with a name to populate `ctx.<name>` each request. */
export type Resolver = (context: RequestContext) => unknown;

// ---------------------------------------------------------------------------
// Boot declarations. Config sections hold values; these hold code references
// and are applied by the shared boot seam (`@kwivajs/testing/boot`), so `kwiva
// dev`, `kwiva serve` and tests compose the app the same way.
// ---------------------------------------------------------------------------

/** Migration units applied once the database is configured. */
export interface DatabaseAppOptions {
  migrations?: object[];
}

/** Auth runtime options; the runtime itself is installed at boot. */
export interface AuthAppOptions {
  /** `{ segment: policy }` map for ability checks (`tickets.list`). */
  policies?: Record<string, object>;
}

/** The active database handle offered to a queue engine installer. */
export interface JobsDatabaseHandle {
  readonly connectionString?: string;
  /** Embedded PGLite instance (opaque here; `@kwivajs/jobs-pg-boss` types it). */
  readonly pglite?: object;
}

/** Stops the installed queue engine. */
export type JobsQueueInstaller = () => Promise<void> | void;

/**
 * Minimal composed job runtime the boot seam can start. `@kwivajs/jobs`'
 * `JobRuntime` satisfies it structurally; `engine` and `schedulerStore` are
 * opaque here because core must not depend on the jobs package.
 */
export interface JobsRuntimeLike {
  /** Underlying queue engine (cast by the jobs-aware consumer). */
  readonly engine: unknown;
  /** Shared scheduler state, when the runtime provides one. */
  readonly schedulerStore?: unknown;
  startWorker(options: {
    readonly queues?: readonly string[];
    readonly concurrency?: number;
  }): { stop(): Promise<void> };
  drainOutbox(options?: { readonly limit?: number }): Promise<unknown>;
  close(): Promise<void>;
}

/** Jobs boot options. */
export interface JobsAppOptions {
  /** Install the app's durable queue engine against the booted database. */
  install?: (
    database: JobsDatabaseHandle
  ) => JobsQueueInstaller | Promise<JobsQueueInstaller>;
  /**
   * Build the app's composed job runtime (engine, stores, listener bridge).
   * Takes precedence over `install`; the boot seam starts its worker and
   * disposes it at shutdown.
   */
  runtime?: (
    database: JobsDatabaseHandle
  ) => JobsRuntimeLike | Promise<JobsRuntimeLike>;
}

/** MCP boot options; the controller is mounted by the boot seam. */
export interface McpAppOptions {
  /** Tool units exposed by the MCP controller. */
  tools?: readonly object[];
  /** Resolve caller/tenant scope for authenticated MCP requests. */
  resolveScope?: (request?: Request) => unknown;
  /** Middleware establishing identity before MCP tools run. */
  middleware?: readonly object[];
}

/** Event dispatch options. */
export interface EventsAppOptions {
  /**
   * Bind the booted app context for work units running outside a request
   * (commands, jobs, tasks). Return a disposer to unbind at shutdown.
   */
  context?: (app: AppContext) => void | (() => void);
}

export interface AppDefinition {
  name: string;
  // Additive registrations — units outside the app tree only (ADR-0013);
  // default folders are discovered, never listed here.
  models?: ModelUnit[];
  controllers?: ControllerDefinition[];
  middleware?: MiddlewareDefinition[];
  services?: ServiceDefinition[];
  policies?: PolicyDefinition[];
  pages?: PageDefinition[];
  jobs?: JobDefinition[] | JobsAppOptions;
  events?: EventDefinition[] | EventsAppOptions;
  listeners?: ListenerDefinition[];
  workflows?: WorkflowDefinition[];
  commands?: CommandDefinition[];
  /** Additive modules shipped outside the app tree (ADR-0108). */
  modules?: ModuleUnit[];
  /**
   * Root providers registered outside the app tree: visible app-wide and
   * implicitly exported to every module. Instantiated lazily by `createApp`.
   */
  providers?: ProviderDefinition<unknown>[];
  /** Additive Panel descriptors shipped outside the app tree. */
  panel?: PanelUnit[];
  /** Additive health-check units shipped outside the app tree. */
  health?: HealthCheckUnit[];
  /** Additive notification units shipped outside the app tree. */
  notifications?: NotificationUnit[];
  macros?: Record<string, MacroDefinition>;
  state?: Record<string, unknown>;
  decorate?: Record<string, unknown>;
  resolve?: Array<[string, Resolver]>;
  /** Database boot declarations (migrations). */
  database?: DatabaseAppOptions;
  /** Auth boot declarations (policy map). */
  auth?: AuthAppOptions;
  /** MCP boot declarations (tools, scope, middleware). */
  mcp?: McpAppOptions;
  /** Server-only middleware per page pattern; pages stay isomorphic. */
  pageMiddleware?: (pattern: string) => object[] | undefined;
}

/** Define an application. Returns the assembly record; see `assembleApp`. */
export function defineApp(options: AppDefinition): AppDefinition {
  return { ...options };
}
