// defineModule — declare an app feature module (ADR-0108).
//
// Convention first: no `name` argument. The folder under `src/modules/`
// supplies the scope and the exported const supplies identity.

import type { ModuleDefinition, ModuleOptions } from "./types";

/** Define a module. Returns a shallow copy tagged `kind: "module"`. */
export function defineModule(options: ModuleOptions): ModuleDefinition {
  return { kind: "module", ...options };
}

/** True for a value produced by `defineModule` (or an equivalent literal). */
export function isModuleDefinition(value: unknown): value is ModuleDefinition {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { kind?: unknown }).kind === "module"
  );
}
