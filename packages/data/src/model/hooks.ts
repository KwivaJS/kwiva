// Lifecycle hook runner (10-database.md#hooks).
//
// Hooks fire inside the ambient transaction with `(ctx, payload)` where `ctx`
// carries the session/transaction and `payload` is the row(s) being operated
// on. `before*` hooks may mutate the payload in place.

import type { ModelHook } from "@kwivajs/core";

export type HookHandler = (
  ctx: HookContext,
  payload: Record<string, unknown> | Array<Record<string, unknown>>
) => void | Promise<void>;

export interface HookContext {
  session?: unknown;
  tx?: unknown;
}

export type HooksMap = Partial<Record<ModelHook, HookHandler | HookHandler[]>>;

/** Extra metadata carried alongside a lifecycle event. */
export interface ModelEventMeta {
  /** The model opted into the audit trail (`audited: true`). */
  readonly audited?: boolean;
  /** Primary-key attribute name (default `"id"`). */
  readonly primaryKey?: string;
  /** Pre-write snapshot (update events): field → value before the change. */
  readonly before?: Record<string, unknown>;
}

/** One lifecycle event forwarded to `onModelEvent` subscribers. */
export interface ModelEvent extends ModelEventMeta {
  readonly model: string;
  readonly hook: ModelHook;
  readonly payload: Record<string, unknown> | Array<Record<string, unknown>>;
}

/** Model-lifecycle observer (`onModelEvent`). */
export type ModelEventHandler = (event: ModelEvent) => void | Promise<void>;

const modelEventHandlers = new Set<ModelEventHandler>();

/**
 * Observe every model lifecycle hook (edge: data → events is wired by the
 * app: `onModelEvent((event) => emitDomainEvent(event))`). Returns unsubscribe.
 */
export function onModelEvent(handler: ModelEventHandler): () => void {
  modelEventHandlers.add(handler);
  return () => {
    modelEventHandlers.delete(handler);
  };
}

/** Clear observers (tests). */
export function clearModelEventHandlers(): void {
  modelEventHandlers.clear();
}

/** Run every handler registered for `name`, in registration order. */
export async function fireHooks(
  hooks: HooksMap,
  name: ModelHook,
  ctx: HookContext,
  payload: Record<string, unknown> | Array<Record<string, unknown>>,
  model?: string,
  meta?: ModelEventMeta
): Promise<void> {
  const handlers = hooks[name];
  if (handlers !== undefined) {
    for (const handler of Array.isArray(handlers) ? handlers : [handlers]) {
      await handler(ctx, payload);
    }
  }
  if (model === undefined) return;
  for (const observer of modelEventHandlers) {
    await observer({
      model,
      hook: name,
      payload,
      ...(meta?.audited === true ? { audited: true } : {}),
      ...(meta?.primaryKey !== undefined
        ? { primaryKey: meta.primaryKey }
        : {}),
      ...(meta?.before !== undefined ? { before: meta.before } : {}),
    });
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
