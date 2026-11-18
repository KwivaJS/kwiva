// Dirty-diff primitives for instances.

import type { BoundModel } from "../types";
import { dataKeys } from "./internals";

export function snapshot(
  instance: object,
  bound: BoundModel
): Record<string, unknown> {
  const snap: Record<string, unknown> = {};
  for (const key of dataKeys(bound)) {
    if (key in instance) snap[key] = (instance as Record<string, unknown>)[key];
  }
  return snap;
}

export function diffCount(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
  field?: string
): number {
  const keys =
    field !== undefined
      ? [field]
      : [...new Set([...Object.keys(a), ...Object.keys(b)])];
  let n = 0;
  for (const key of keys) {
    if (
      !Object.is(a[key], b[key]) &&
      JSON.stringify(a[key]) !== JSON.stringify(b[key])
    )
      n++;
  }
  return n;
}
