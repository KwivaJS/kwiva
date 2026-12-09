// Per-kind identity projection (ADR-0108).
//
// Scope is not one global rename. Controllers get a scoped route-id name and
// prefixed paths; services get a scoped registry key; listeners get a scoped
// display name; policies/models/events keep their raw names because their
// consumers key by them. Pages get the module prefix applied to their
// effective route.

import type { UnitKind, UnitRegistry } from "../discover";
import { joinRoutePath } from "../route-path";
import { scopedName } from "./identity";
import type { ModuleUnitRegistry, ScopedRegisteredUnit } from "./types";

interface PrefixableRoute {
  fullPath: string;
  middleware?: unknown[];
  [key: string]: unknown;
}

interface PrefixableController {
  routes: PrefixableRoute[];
  [key: string]: unknown;
}

function isControllerLike(value: unknown): value is PrefixableController {
  return (
    typeof value === "object" &&
    value !== null &&
    Array.isArray((value as { routes?: unknown }).routes)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Middleware const name → unit, per module scope. */
function middlewareNames(
  units: ModuleUnitRegistry
): Map<string, Map<string, unknown>> {
  const byScope = new Map<string, Map<string, unknown>>();
  for (const unit of units.middleware) {
    if (unit.module === undefined) continue;
    let names = byScope.get(unit.module.name);
    if (names === undefined) {
      names = new Map();
      byScope.set(unit.module.name, names);
    }
    names.set(unit.name, unit.unit);
  }
  return byScope;
}

/** Resolve string middleware refs against the owning module's units. */
function projectController(
  unit: ScopedRegisteredUnit,
  names: Map<string, unknown> | undefined
): ScopedRegisteredUnit {
  const name = scopedName(unit);
  if (!isControllerLike(unit.unit)) return { ...unit, name };
  const prefix = unit.module?.definition.prefix;
  const moduleMiddleware = unit.module?.definition.middleware ?? [];
  const routes = unit.unit.routes.map((route) => ({
    ...route,
    fullPath:
      prefix === undefined
        ? route.fullPath
        : joinRoutePath(prefix, route.fullPath),
    middleware: [
      ...moduleMiddleware,
      ...(route.middleware ?? []).map((step) =>
        typeof step === "string" && names?.has(step) ? names.get(step) : step
      ),
    ],
  }));
  return { ...unit, name, unit: { ...unit.unit, routes } };
}

function projectPage(unit: ScopedRegisteredUnit): ScopedRegisteredUnit {
  const prefix = unit.module?.definition.prefix;
  if (prefix === undefined || prefix === "/") return unit;
  if (isRecord(unit.unit) && typeof unit.unit["path"] === "string") {
    return {
      ...unit,
      unit: { ...unit.unit, path: joinRoutePath(prefix, unit.unit["path"]) },
    };
  }
  return { ...unit, route: joinRoutePath(prefix, unit.route ?? "/") };
}

function projectUnit(
  kind: UnitKind,
  unit: ScopedRegisteredUnit,
  names: Map<string, Map<string, unknown>>
): ScopedRegisteredUnit {
  if (kind === "controllers") {
    return projectController(
      unit,
      unit.module === undefined ? undefined : names.get(unit.module.name)
    );
  }
  if (kind === "pages") return projectPage(unit);
  // Route ids, service bag keys and listener diagnostics can be namespaced.
  if (kind === "services" || kind === "listeners") {
    return { ...unit, name: scopedName(unit) };
  }
  return unit;
}

/** Apply identity projections and module route prefixes. */
export function projectUnits(units: ModuleUnitRegistry): ModuleUnitRegistry {
  const names = middlewareNames(units);
  const projected = {} as ModuleUnitRegistry;
  for (const kind of Object.keys(units) as UnitKind[]) {
    projected[kind] = units[kind].map((unit) => projectUnit(kind, unit, names));
  }
  return projected;
}

/** Drop module metadata into the plain registry shape core consumers use. */
export function toRegistry(units: ModuleUnitRegistry): UnitRegistry {
  const registry = {} as UnitRegistry;
  for (const kind of Object.keys(units) as UnitKind[]) {
    registry[kind] = units[kind];
  }
  return registry;
}
