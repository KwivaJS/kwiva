// Global assembly — run discovery, merge additive arrays (units outside the
// app tree), dedupe by const identity, and derive page routes (ADR-0013,
// ADR-0014). An explicit page `path` wins over the derived route.
//
// Internal to the app domain: `assembleModules` composes this with module
// discovery; the public `assembleApp` returns the final merged registry.

import type { AppDefinition } from "./define-app";
import {
  discoverUnits,
  type RegisteredUnit,
  type UnitKind,
  type UnitRegistry,
} from "./discover";

/** Which `AppDefinition` array holds the additive units for each kind. */
const ADDITIVE_KEY: Record<UnitKind, keyof AppDefinition | undefined> = {
  models: "models",
  services: "services",
  policies: "policies",
  jobs: "jobs",
  events: "events",
  listeners: "listeners",
  tasks: undefined,
  workflows: "workflows",
  commands: "commands",
  controllers: "controllers",
  middleware: "middleware",
  pages: "pages",
};

/** Merge the additive units for one kind into its discovered units. */
function mergeAdditive(
  kind: UnitKind,
  units: RegisteredUnit[],
  additive: Array<{ path?: string }> | undefined
): RegisteredUnit[] {
  const seen = new Set<string>();
  const merged: RegisteredUnit[] = [];
  for (const unit of units) {
    seen.add(unit.name);
    merged.push(unit);
  }
  for (const [index, unit] of (additive ?? []).entries()) {
    const name = `additive:${index}`;
    if (seen.has(name)) continue;
    seen.add(name);
    merged.push({
      name,
      source: "<additive>",
      unit,
      route: kind === "pages" ? unit.path : undefined,
    });
  }
  return merged;
}

/** Discover the global app tree and merge `AppDefinition` additive arrays. */
export async function assembleGlobal(
  app: AppDefinition,
  root: string = process.cwd()
): Promise<UnitRegistry> {
  const discovered = await discoverUnits(root);
  for (const kind of Object.keys(discovered) as UnitKind[]) {
    const key = ADDITIVE_KEY[kind];
    const additive =
      key === undefined
        ? undefined
        : (app[key] as Array<{ path?: string }> | undefined);
    discovered[kind] = mergeAdditive(kind, discovered[kind], additive);
  }
  return discovered;
}
