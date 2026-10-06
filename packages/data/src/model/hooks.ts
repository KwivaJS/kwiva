// Lifecycle hook runner (10-database.md#hooks).
//
// Hooks fire inside the ambient transaction with `(ctx, payload)` where `ctx`
// carries the session/transaction and `payload` is the row(s) being operated
// on. `before*` hooks may mutate the payload in place.

import type { ModelHook } from "@kwiva/core";

export type HookHandler = (
  ctx: HookContext,
  payload: Record<string, unknown> | Array<Record<string, unknown>>
) => void | Promise<void>;

export interface HookContext {
  session?: unknown;
  tx?: unknown;
}

export type HooksMap = Partial<Record<ModelHook, HookHandler | HookHandler[]>>;

/** Run every handler registered for `name`, in registration order. */
export async function fireHooks(
  hooks: HooksMap,
  name: ModelHook,
  ctx: HookContext,
  payload: Record<string, unknown> | Array<Record<string, unknown>>
): Promise<void> {
  const handlers = hooks[name];
  if (handlers === undefined) return;
  for (const handler of Array.isArray(handlers) ? handlers : [handlers]) {
    await handler(ctx, payload);
  }
}

/** Merge an options-style hooks object with chained `.hook()` additions. */
export function mergeHooks(
  base: HooksMap,
  name: ModelHook,
  handler: HookHandler
): HooksMap {
  const existing = base[name];
  const list =
    existing === undefined
      ? []
      : Array.isArray(existing)
        ? [...existing]
        : [existing];
  return { ...base, [name]: [...list, handler] };
}

/** Hook names present in a hooks map (for IR emission). */
export function hookNames(hooks: HooksMap): ModelHook[] {
  return (Object.keys(hooks) as ModelHook[]).filter((name) => {
    const handlers = hooks[name];
    return (
      handlers !== undefined &&
      (Array.isArray(handlers) ? handlers.length > 0 : true)
    );
  });
}
