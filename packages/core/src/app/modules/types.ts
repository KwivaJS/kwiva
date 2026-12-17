// Module system types (ADR-0108) — an app-local composition unit.
//
// A module groups related units under `src/modules/<scope>/`. The folder is
// the scope; the exported const name is the identity (ADR-0009). A module is
// NOT a package, a `defineApp` replacement, or a runtime plugin system.

import type { RegisteredUnit, UnitKind, UnitRegistry } from "../discover";
import type { MiddlewareDefinition, Resolver } from "../define-app";
import type { ProviderDefinition } from "../providers/define-provider";
import type { ProviderModule } from "../providers/graph";

/** What `defineModule` returns. `kind` makes discovery unambiguous. */
export interface ModuleDefinition {
  readonly kind: "module";
  /** URL namespace prepended to controllers and pages. */
  readonly prefix?: string;
  /** Set false to skip discovery without deleting the folder. */
  readonly enabled?: boolean;
  /** Module-scoped middleware available to module controllers. */
  readonly middleware?: MiddlewareDefinition[];
  /** Additive app-context bags, merged after global app values. */
  readonly state?: Record<string, unknown>;
  readonly decorate?: Record<string, unknown>;
  readonly resolve?: Array<[string, Resolver]>;
  /** Providers owned by this module; private unless listed in `exports`. */
  readonly providers?: ProviderDefinition<unknown>[];
  /** The module's public provider contract (importers may resolve these). */
  readonly exports?: ProviderDefinition<unknown>[];
}

/** Options accepted by `defineModule` (`kind` is added by the factory). */
export type ModuleOptions = Omit<ModuleDefinition, "kind">;

/** One discovered module: folder scope + const identity + source. */
export interface ModuleScope {
  /** Folder name, e.g. `blog`. */
  readonly name: string;
  /** Const export name, e.g. `BlogModule`. */
  readonly identity: string;
  /** `module.ts` path relative to the app root. */
  readonly source: string;
  readonly definition: ModuleDefinition;
}

/** A registered unit that may belong to a module. */
export interface ScopedRegisteredUnit<U = unknown> extends RegisteredUnit<U> {
  readonly module?: ModuleScope;
}

/** Units grouped by kind, one entry per module. */
export type ModuleUnitRegistry = Record<UnitKind, ScopedRegisteredUnit[]>;

/** Module index produced by discovery/assembly. */
export interface ModuleRegistry {
  readonly modules: readonly ModuleScope[];
  readonly units: ModuleUnitRegistry;
}

/** Full assembly: module index plus the ready-to-consume unit registry. */
export interface ModuleAssembly extends ModuleRegistry {
  readonly registry: UnitRegistry;
  /** Provider visibility boundaries derived from the modules (one per module
   *  that declares providers). */
  readonly providerModules: readonly ProviderModule[];
}
