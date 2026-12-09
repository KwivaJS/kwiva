// Module unit discovery (ADR-0108).
//
// Mirrors the global app tree inside one module folder. The folder for each
// kind comes from `moduleFolderFor`, so new `UnitKind`s are mirrored without
// touching this file. Pages recurse; every other kind stays flat (core's
// `discoverFolderAt` owns those rules).

import {
  DEFAULT_FOLDERS,
  discoverFolderAt,
  discoverKind,
  type UnitKind,
} from "../discover";
import { discoverModules } from "./discover-modules";
import { moduleKindFolder } from "./folders";
import type {
  ModuleScope,
  ModuleUnitRegistry,
  ScopedRegisteredUnit,
} from "./types";

function emptyRegistry(): ModuleUnitRegistry {
  const registry = {} as ModuleUnitRegistry;
  for (const kind of Object.keys(DEFAULT_FOLDERS) as UnitKind[]) {
    registry[kind] = [];
  }
  return registry;
}

/** Discover every unit of one module, grouped by kind. */
export async function discoverModuleUnits(
  root: string,
  scope: ModuleScope
): Promise<ModuleUnitRegistry> {
  const registry = emptyRegistry();
  for (const kind of Object.keys(registry) as UnitKind[]) {
    const folder = moduleKindFolder(scope.name, kind);
    const units = await discoverFolderAt(root, folder, kind);
    registry[kind] = units.map((unit) => ({ ...unit, module: scope }));
  }
  return registry;
}

/**
 * Discover one kind across the global app tree and every module. Used by CLI
 * commands that load a single kind without booting the whole app.
 */
export async function discoverAppKind(
  root: string,
  kind: UnitKind
): Promise<ScopedRegisteredUnit[]> {
  const units: ScopedRegisteredUnit[] = await discoverKind(root, kind);
  for (const scope of await discoverModules(root)) {
    const folder = moduleKindFolder(scope.name, kind);
    const found = await discoverFolderAt(root, folder, kind);
    units.push(...found.map((unit) => ({ ...unit, module: scope })));
  }
  return units;
}
