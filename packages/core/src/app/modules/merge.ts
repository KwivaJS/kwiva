// Module unit merging (ADR-0108).
//
// Order is global discovered → module discovered → additive arrays. Core's
// additive merge already ran during global discovery, so the effective order
// is global+additive → modules; module units are scoped, so no key overlaps.

import type { UnitKind, UnitRegistry } from "../discover";
import type { ModuleUnitRegistry } from "./types";

/** Concatenate global units with module units, kind by kind. */
export function mergeUnits(
  global: UnitRegistry,
  modules: ModuleUnitRegistry
): ModuleUnitRegistry {
  const merged = {} as ModuleUnitRegistry;
  for (const kind of Object.keys(global) as UnitKind[]) {
    merged[kind] = [...global[kind], ...modules[kind]];
  }
  return merged;
}
