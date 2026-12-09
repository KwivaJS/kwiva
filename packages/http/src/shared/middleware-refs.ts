// Middleware reference resolution shared by the HTTP pipeline and the UI
// renderer. Type-only imports keep this module browser-safe (no engine).

import type { Middleware } from "../middleware/define-middleware";

/** Resolve middleware refs, expanding named groups (unknown names throw). */
export function resolveMiddlewareRefs(
  refs: ReadonlyArray<Middleware | string> | undefined,
  groups: Record<string, Middleware[]> | undefined
): Middleware[] {
  const out: Middleware[] = [];
  for (const ref of refs ?? []) {
    if (typeof ref !== "string") {
      out.push(ref);
      continue;
    }
    const group = groups?.[ref];
    if (group === undefined)
      throw new Error(`unknown middleware group "${ref}"`);
    out.push(...group);
  }
  return out;
}
