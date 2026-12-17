// Dirty-state queries for instances (isDirty/isClean/wasChanged/getOriginal).

import type { AnyInstance } from "./base";
import { cloneSnapshot, diffCount, snapshot } from "./diff";
import { internalsOf } from "./internals";
import { resolveKey } from "./keys";

export function computeDirty(
  instance: AnyInstance,
  field?: string | ((f: Record<string, string>) => string)
): boolean {
  const { bound, original } = internalsOf(instance);
  return diffCount(original, snapshot(instance, bound), resolveKey(field)) > 0;
}

export function computeWasChanged(
  instance: AnyInstance,
  field?: string | ((f: Record<string, string>) => string)
): boolean {
  const { bound, preSave } = internalsOf(instance);
  if (preSave === undefined) return false;
  return diffCount(preSave, snapshot(instance, bound), resolveKey(field)) > 0;
}

export function computeOriginal(
  instance: AnyInstance,
  field?: string | ((f: Record<string, string>) => string)
): unknown {
  const { original } = internalsOf(instance);
  if (field === undefined) return cloneSnapshot(original);
  return original[resolveKey(field) as string];
}

export function isTrashed(instance: AnyInstance): boolean {
  return instance["deletedAt"] != null;
}
