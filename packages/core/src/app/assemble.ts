// Assembly entry point (ADR-0013, ADR-0014, ADR-0108).
//
// `assembleApp` keeps its public shape (`UnitRegistry`) and is now
// module-aware; `assembleModules` exposes the module index alongside it.

import type { AppDefinition } from "./define-app";
import type { UnitRegistry } from "./discover";
import { assembleModules } from "./assemble-modules";

export { assembleModules } from "./assemble-modules";

/** Assemble the app: discovery, additive arrays, modules, prefixes. */
export async function assembleApp(
  app: AppDefinition,
  root: string = process.cwd()
): Promise<UnitRegistry> {
  return (await assembleModules(app, root)).registry;
}
