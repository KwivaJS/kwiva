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
// Later milestones add fields to these interfaces additively.
// ---------------------------------------------------------------------------

/** Opaque registration seam for discovered models (the frozen contract for
 *  the compiled shape lives in `model-ir.ts` as `ModelDefinition`). */
export interface ModelUnit {}
export interface ServiceDefinition {}
export interface PolicyDefinition {}
export interface ControllerDefinition {}
export interface MiddlewareDefinition {}
export interface JobDefinition {}
export interface EventDefinition {}
export interface TaskDefinition {}
export type { CommandDefinition } from "../command/define-command";
import type { CommandDefinition } from "../command/define-command";

/** Page definition seam (ADR-0014): an explicit `path` wins over derivation. */
export interface PageDefinition {
  path?: string;
}

export interface MacroDefinition {}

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
  commands?: CommandDefinition[];
  macros?: Record<string, MacroDefinition>;
  state?: Record<string, unknown>;
  decorate?: Record<string, unknown>;
  resolve?: Array<[string, Resolver]>;
}

/** Define an application. Returns the assembly record; see `assembleApp`. */
export function defineApp(options: AppDefinition): AppDefinition {
  return { ...options };
}
