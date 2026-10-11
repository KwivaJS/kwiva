// Macros — per-route shorthand options expanded at mount time
// (`11-server.md`: `api.get('/:id', handler, { auth: true, cache: 60 })`).
//
// Macros are declared in `defineApp({ macros })` and expanded when routes
// mount (the builder records raw options; only the mounter sees the app
// registry). A macro pushes middleware/hooks for its value:

import type { Middleware } from "../middleware/define-middleware";
import type { HttpContext } from "../pipeline/context";

export interface MacroHooks {
  beforeHandle: Array<(ctx: HttpContext) => unknown>;
  afterHandle: Array<(ctx: HttpContext) => unknown>;
  middleware: Middleware[];
}

export type MacroDefinition = (value: unknown, hooks: MacroHooks) => void;

export interface MacroExpansion {
  middleware: Middleware[];
  beforeHandle: Array<(ctx: HttpContext) => unknown>;
  afterHandle: Array<(ctx: HttpContext) => unknown>;
}

/** Expand raw per-route macro options against the app registry. */
export function expandMacros(
  registry: Record<string, MacroDefinition> | undefined,
  options: Record<string, unknown> | undefined
): MacroExpansion {
  const out: MacroExpansion = {
    middleware: [],
    beforeHandle: [],
    afterHandle: [],
  };
  if (registry === undefined || options === undefined) return out;
  for (const [key, value] of Object.entries(options)) {
    const macro = registry[key];
    if (macro === undefined) throw new Error(`unknown macro "${key}"`);
    (macro as MacroDefinition)(value, out);
  }
  return out;
}
