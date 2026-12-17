// Field-level diffs for the audit trail. `diffValues` is symmetric: passing
// only `after` describes a create, only `before` a delete, both an update.

import type { AuditChanges, AuditFieldChange } from "./event";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Structural equality across the values a row can hold (Date aware). */
export function valuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a instanceof Date || b instanceof Date) {
    return (
      a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
    );
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    return a.every((item, index) => valuesEqual(item, b[index]));
  }
  if (isRecord(a) && isRecord(b)) {
    const aKeys = Object.keys(a);
    if (aKeys.length !== Object.keys(b).length) return false;
    return aKeys.every((key) => key in b && valuesEqual(a[key], b[key]));
  }
  return false;
}

export interface DiffOptions {
  /** Field names never recorded (timestamps, framework columns). */
  readonly ignore?: readonly string[];
}

/**
 * Diff two row snapshots. Unchanged fields are dropped; a missing side is
 * omitted from the pair, so a create is `{ field: { to } }` and a delete is
 * `{ field: { from } }`.
 */
export function diffValues(
  before: Record<string, unknown> | undefined,
  after: Record<string, unknown> | undefined,
  options: DiffOptions = {}
): AuditChanges {
  const ignore = new Set(options.ignore ?? []);
  const keys = new Set([
    ...Object.keys(before ?? {}),
    ...Object.keys(after ?? {}),
  ]);
  const changes: AuditChanges = {};
  for (const key of keys) {
    if (ignore.has(key)) continue;
    const from = before?.[key];
    const to = after?.[key];
    if (valuesEqual(from, to)) continue;
    const change: { from?: unknown; to?: unknown } = {};
    if (from !== undefined) change.from = from;
    if (to !== undefined) change.to = to;
    if (change.from !== undefined || change.to !== undefined) {
      changes[key] = change as AuditFieldChange;
    }
  }
  return changes;
}
