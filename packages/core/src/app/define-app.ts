// defineApp — application definition (ADR-0013, ADR-0014).
//
// `defineApp` returns an `AppDefinition` record (not the running server).
// Discovery and assembly live in `./discover` and `./assemble`; the unit
// interfaces below are the opaque registration seams owned by the defining
// packages.

import type { RequestContext } from "../context/context";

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
export type { CommandDefinition } from "../command/define-command";
import type { CommandDefinition } from "../command/define-command";

/** Page definition seam (ADR-0014): an explicit `path` wins over derivation. */
export interface PageDefinition {
  path?: string;
}

/** A macro is a function in `@kwiva/http`; core keeps the seam structural. */
export type MacroDefinition = object;

/** Per-request resolver: pairs with a name to populate `ctx.<name>` each request. */
export type Resolver = (context: RequestContext) => unknown;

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
  jobs?: JobDefinition[];
  events?: EventDefinition[];
  listeners?: ListenerDefinition[];
  workflows?: WorkflowDefinition[];
  commands?: CommandDefinition[];
  /** Additive modules shipped outside the app tree (ADR-0108). */
  modules?: ModuleUnit[];
  macros?: Record<string, MacroDefinition>;
  state?: Record<string, unknown>;
  decorate?: Record<string, unknown>;
  resolve?: Array<[string, Resolver]>;
}

/** Define an application. Returns the assembly record; see `assembleApp`. */
export function defineApp(options: AppDefinition): AppDefinition {
  return { ...options };
}
