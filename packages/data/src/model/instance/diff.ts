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

/**
 * Structural equality that survives the values a row can hold: bigint and
 * other primitives compare with `Object.is` (never `JSON.stringify`, which
 * throws on bigint), dates by time, arrays and plain objects recursively.
 */
export function valuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a instanceof Date || b instanceof Date) {
    return (
      a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
    );
  }
  if (
    typeof a !== "object" ||
    a === null ||
    typeof b !== "object" ||
    b === null
  ) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    return a.every((value, index) => valuesEqual(value, b[index]));
  }
  if (a instanceof Uint8Array || b instanceof Uint8Array) {
    if (
      !(a instanceof Uint8Array) ||
      !(b instanceof Uint8Array) ||
      a.length !== b.length
    ) {
      return false;
    }
    return a.every((value, index) => value === b[index]);
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const leftKeys = Object.keys(left);
  if (leftKeys.length !== Object.keys(right).length) return false;
  return leftKeys.every(
    (key) => key in right && valuesEqual(left[key], right[key])
  );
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
    if (!valuesEqual(a[key], b[key])) n++;
  }
  return n;
}
