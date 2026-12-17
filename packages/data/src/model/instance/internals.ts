// Instance internals — non-enumerable state kept off the data surface.

import type { BoundModel } from "../types";

export interface Internals {
  bound: BoundModel;
  exists: boolean;
  original: Record<string, unknown>;
  preSave: Record<string, unknown> | undefined;
}

const INTERNALS = new WeakMap<object, Internals>();

export function internalsOf(instance: object): Internals {
  const internals = INTERNALS.get(instance);
  if (internals === undefined) throw new Error("not a model instance");
  return internals;
}

export function setInternals(instance: object, internals: Internals): void {
  INTERNALS.set(instance, internals);
}

const dataKeyCache = new WeakMap<BoundModel, string[]>();

export function dataKeys(bound: BoundModel): string[] {
  const cached = dataKeyCache.get(bound);
  if (cached !== undefined) return cached;
  const keys = [...Object.keys(bound.ir.fields), ...virtualKeyAliases(bound)];
  dataKeyCache.set(bound, keys);
  return keys;
}

/** FK aliases injected by relations (`authorId`; `commentableId`/`Type`). */
function virtualKeyAliases(bound: BoundModel): string[] {
  const keys: string[] = [];
  for (const r of Object.values(bound.ir.relations)) {
    if (r.type === "belongsTo") keys.push(`${r.name}Id`);
    else if (r.type === "morphTo") keys.push(`${r.name}Id`, `${r.name}Type`);
  }
  return keys;
}
