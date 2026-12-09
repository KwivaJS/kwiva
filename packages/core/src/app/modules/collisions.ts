// Module collisions (ADR-0108).
//
// Scope is projected per kind, not globally: two modules may both export
// `PostsController`, but they cannot both register the model `Post` or the
// policy resource `posts`, because those consumers key by the raw name.

import type { UnitKind } from "../discover";
import { unitKey, unitSource } from "./identity";
import type { ModuleUnitRegistry, ScopedRegisteredUnit } from "./types";

function duplicate(
  kind: string,
  name: string,
  first: ScopedRegisteredUnit,
  second: ScopedRegisteredUnit
): Error {
  return new Error(
    `duplicate ${kind} "${name}" (${unitSource(first)} vs ${unitSource(second)})`
  );
}

/** Same dedupe key inside one scope (or the global scope). */
function assertScopedKeys(units: ModuleUnitRegistry): void {
  const seen = new Map<string, ScopedRegisteredUnit>();
  for (const kind of Object.keys(units) as UnitKind[]) {
    for (const unit of units[kind]) {
      const key = `${kind}:${unitKey(unit)}`;
      const previous = seen.get(key);
      if (previous !== undefined && previous.unit !== unit.unit) {
        throw duplicate(kind, unitKey(unit), previous, unit);
      }
      seen.set(key, unit);
    }
  }
}

/** Models key by const name in the data registry; names are global. */
function assertUniqueModels(units: readonly ScopedRegisteredUnit[]): void {
  const seen = new Map<string, ScopedRegisteredUnit>();
  for (const unit of units) {
    const previous = seen.get(unit.name);
    if (previous !== undefined && previous.unit !== unit.unit) {
      throw duplicate("model", unit.name, previous, unit);
    }
    seen.set(unit.name, unit);
  }
}

/** Policies/gates derive their resource from the const-name suffix. */
function assertUniqueAbilities(
  units: readonly ScopedRegisteredUnit[],
  suffix: "Policy" | "Gate"
): void {
  const seen = new Map<string, ScopedRegisteredUnit>();
  for (const unit of units) {
    if (!unit.name.endsWith(suffix)) continue;
    const resource = unit.name.slice(0, -suffix.length).toLowerCase();
    const previous = seen.get(resource);
    if (previous !== undefined && previous.unit !== unit.unit) {
      throw duplicate(suffix.toLowerCase(), resource, previous, unit);
    }
    seen.set(resource, unit);
  }
}

/** Events register by their runtime name (or const name fallback). */
function assertUniqueEvents(units: readonly ScopedRegisteredUnit[]): void {
  const seen = new Map<string, ScopedRegisteredUnit>();
  for (const unit of units) {
    const runtimeName = (unit.unit as { name?: unknown }).name;
    const name = typeof runtimeName === "string" ? runtimeName : unit.name;
    const previous = seen.get(name);
    if (previous !== undefined && previous.unit !== unit.unit) {
      throw duplicate("event", name, previous, unit);
    }
    seen.set(name, unit);
  }
}

/** Validate every cross-module collision the consumers cannot scope. */
export function assertNoCollisions(units: ModuleUnitRegistry): void {
  assertScopedKeys(units);
  assertUniqueModels(units.models);
  assertUniqueAbilities(units.policies, "Policy");
  assertUniqueAbilities(units.policies, "Gate");
  assertUniqueEvents(units.events);
}
