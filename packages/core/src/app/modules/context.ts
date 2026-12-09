// Module app-context bags (ADR-0108).
//
// Modules may add `state`, `decorate` and `resolve` entries. They merge after
// the global app values and before host-injected options, using the existing
// app-context path (no new ambient store).

import type { Resolver } from "../define-app";
import type { ModuleScope } from "./types";

export interface ModuleContextBags {
  readonly state: Record<string, unknown>;
  readonly decorate: Record<string, unknown>;
  readonly resolve: Array<[string, Resolver]>;
}

/** Merge every module's context bags in discovery order. */
export function moduleContextBags(
  modules: readonly ModuleScope[]
): ModuleContextBags {
  const state: Record<string, unknown> = {};
  const decorate: Record<string, unknown> = {};
  const resolve: Array<[string, Resolver]> = [];
  for (const scope of modules) {
    Object.assign(state, scope.definition.state ?? {});
    Object.assign(decorate, scope.definition.decorate ?? {});
    resolve.push(...(scope.definition.resolve ?? []));
  }
  return { state, decorate, resolve };
}
