// Optimistic locking (D-18): guard, stale-write rejection and the locked
// where-clause for instance persistence.

import { ConflictError } from "@kwivajs/core";

import type { WhereNode } from "../../query/compiler";
import { resolveBinding } from "../../query/compiler";
import type { BoundModel } from "../types";
import type { AnyInstance } from "./base";
import { pkWhere } from "./keys";

export type PersistBinding = ReturnType<typeof resolveBinding>;

/** Guard captured from a loaded version value: field, column and old value. */
export interface LockGuard {
  field: string;
  column: string;
  value: number | bigint;
}

/**
 * The optimistic-lock guard for `source`, when the model declares one via
 * `optimisticLock` and the loaded row carries a numeric version.
 */
export function lockGuardOf(
  bound: BoundModel,
  binding: PersistBinding,
  source: Record<string, unknown>
): LockGuard | undefined {
  const field = (bound.ir.options as { optimisticLock?: string })
    .optimisticLock;
  if (field === undefined) return undefined;
  const column = binding.columns.get(field);
  const value = source[field];
  if (
    column === undefined ||
    (typeof value !== "number" && typeof value !== "bigint")
  ) {
    return undefined;
  }
  return { field, column, value };
}

/** PK predicate plus the lock predicate (version = loaded value). */
export function whereOf(
  binding: PersistBinding,
  instance: AnyInstance,
  lock: LockGuard | undefined
): WhereNode[] {
  const wheres = pkWhere(binding, instance);
  if (lock !== undefined) {
    wheres.push({
      kind: "basic",
      field: lock.field,
      op: "=",
      value: lock.value,
      raw: false,
    });
  }
  return wheres;
}

export function nextLockValue(lock: LockGuard): number | bigint {
  return typeof lock.value === "bigint" ? lock.value + 1n : lock.value + 1;
}

export function conflictError(lock: LockGuard): ConflictError {
  return new ConflictError(
    `Record was modified by another process (optimistic lock "${lock.field}")`
  );
}

/** A guarded write that matched no row lost the race: reject, don't lie. */
export function assertNotStale(
  rows: unknown[],
  lock: LockGuard | undefined
): void {
  if (rows.length === 0 && lock !== undefined) throw conflictError(lock);
}
