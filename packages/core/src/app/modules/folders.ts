// Module folder mapping (ADR-0108).
//
// The module tree mirrors the global app tree. Instead of keeping a second
// folder table that drifts when a `UnitKind` is added, derive every module
// folder from `DEFAULT_FOLDERS`:
//
//   src/app/models          → models
//   src/app/http/controllers → http/controllers
//   src/ui/pages             → ui/pages
//   src/app/workflows        → workflows

import { DEFAULT_FOLDERS, type UnitKind } from "../discover";

/** Root of the module tree, relative to the app root. */
export const MODULE_ROOT = "src/modules";

/** Mirror an app-relative folder inside a module (`src/app/models` → `models`). */
export function moduleRelativeFolder(globalFolder: string): string {
  return globalFolder.replace(/^src\/(app\/)?/, "");
}

/** Mirror folder for one unit kind, relative to a module root. */
export function moduleFolderFor(kind: UnitKind): string {
  return moduleRelativeFolder(DEFAULT_FOLDERS[kind]);
}

/** Absolute-ish folder for one module kind under an app root. */
export function moduleKindFolder(scope: string, kind: UnitKind): string {
  return `${MODULE_ROOT}/${scope}/${moduleFolderFor(kind)}`;
}

/** Folder holding a module's `module.ts`. */
export function moduleFolder(scope: string): string {
  return `${MODULE_ROOT}/${scope}`;
}
