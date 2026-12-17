// Persistence for instances: save/update/delete/forceDelete/restore.
//
// All paths funnel through the compiler (no builder import — avoids a
// runtime cycle).

import { ConflictError, KwivaError } from "@kwiva/core";

import { getDb, transaction } from "../../runtime";
import {
  compileWriteBase,
  executeMapped,
  resolveBinding,
} from "../../query/compiler";
import type { WhereNode } from "../../query/compiler";
import { hydrateRow } from "../../query/hydrate";
import { toDriver } from "../../query/state";
import { fireHooks, type ModelEvent } from "../hooks";
import type { AnyInstance } from "./base";
import type { BoundModel } from "../types";
import { snapshot, valuesEqual } from "./diff";
import { filterInput, prepareWrite, stampDefaults } from "./hydrate";
import { applyReadCasts } from "../casts";
import { internalsOf } from "./internals";
import { pickData, pkWhere } from "./keys";

export async function persistSave(instance: AnyInstance): Promise<AnyInstance> {
  const { bound } = internalsOf(instance);
  const binding = resolveBinding(bound);
  // One transaction per save: a throwing after-hook must not leave the row
  // committed (nested calls become savepoints).
  return transaction(() =>
    internalsOf(instance).exists
      ? updateExisting(instance, bound, binding)
      : insertNew(instance, bound, binding)
  );
}

type PersistBinding = ReturnType<typeof resolveBinding>;

/** Reject persistence of an instance whose primary key is not loaded. */
function assertKeyed(binding: PersistBinding, instance: AnyInstance): void {
  const value = instance[binding.pkField];
  if (value === undefined || value === null) {
    throw new KwivaError(
      "VALIDATION",
      `cannot persist "${binding.table}": primary key "${binding.pkField}" is not loaded (partial select?)`
    );
  }
}

/** Fire one lifecycle hook with the model identity and audit metadata. */
function fire(
  bound: BoundModel,
  hook: ModelEvent["hook"],
  payload: Record<string, unknown> | Array<Record<string, unknown>>,
  before?: Record<string, unknown>
): Promise<void> {
  return fireHooks(
    bound.hooks,
    hook,
    {},
    payload,
    bound.name ?? bound.table ?? "Model",
    {
      audited: bound.audited,
      primaryKey: bound.ir.options.primaryKey ?? "id",
      ...(before !== undefined ? { before } : {}),
    }
  );
}

// ---------------------------------------------------------------------------
// Optimistic locking (D-18)
// ---------------------------------------------------------------------------

/** Guard captured from a loaded version value: field, column and old value. */
interface LockGuard {
  field: string;
  column: string;
  value: number | bigint;
}

/**
 * The optimistic-lock guard for `source`, when the model declares one via
 * `optimisticLock` and the loaded row carries a numeric version.
 */
function lockGuardOf(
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
function whereOf(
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

function nextLockValue(lock: LockGuard): number | bigint {
  return typeof lock.value === "bigint" ? lock.value + 1n : lock.value + 1;
}

function conflictError(lock: LockGuard): ConflictError {
  return new ConflictError(
    `Record was modified by another process (optimistic lock "${lock.field}")`
  );
}

/** A guarded write that matched no row lost the race: reject, don't lie. */
function assertNotStale(rows: unknown[], lock: LockGuard | undefined): void {
  if (rows.length === 0 && lock !== undefined) throw conflictError(lock);
}

// ---------------------------------------------------------------------------
// Write helpers
// ---------------------------------------------------------------------------

/** Field-keyed dirty map → column-keyed SET map (skips `undefined` unsets). */
function buildSet(
  binding: PersistBinding,
  dirty: Record<string, unknown>
): Record<string, unknown> {
  const set: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(dirty)) {
    // `undefined` means "unset", never SQL NULL: an all-undefined diff must
    // not compile to `update "t" set where …`.
    if (value === undefined) continue;
    const column = binding.columns.get(key);
    if (column !== undefined)
      set[column] = toDriver(value, binding.kinds.get(column));
  }
  return set;
}

function stampUpdatedAt(
  bound: BoundModel,
  binding: PersistBinding,
  set: Record<string, unknown>
): void {
  if (bound.ir.options.timestamps && binding.columns.has("updatedAt")) {
    set[binding.columns.get("updatedAt") as string] = new Date();
  }
}

async function executeUpdate(
  binding: PersistBinding,
  set: Record<string, unknown>,
  wheres: WhereNode[],
  withTrashed = false
): Promise<unknown[]> {
  return (await compileWriteBase(
    getDb(),
    binding,
    {
      wheres,
      orderBys: [],
      withs: [],
      joins: [],
      withTrashedFlag: withTrashed,
    },
    "update"
  )
    .set(set)
    .returning(binding.pkColumn)
    .execute()) as unknown[];
}

async function executeDelete(
  binding: PersistBinding,
  wheres: WhereNode[],
  withTrashed = false
): Promise<unknown[]> {
  return (await compileWriteBase(
    getDb(),
    binding,
    {
      wheres,
      orderBys: [],
      withs: [],
      joins: [],
      withTrashedFlag: withTrashed,
    },
    "delete"
  )
    .returning(binding.pkColumn)
    .execute()) as unknown[];
}

/** Dirty-field UPDATE path for an already-persisted instance. */
async function updateExisting(
  instance: AnyInstance,
  bound: BoundModel,
  binding: PersistBinding
): Promise<AnyInstance> {
  assertKeyed(binding, instance);
  const original = internalsOf(instance).original;
  const current = snapshot(instance, bound);
  const dirty: Record<string, unknown> = {};
  for (const key of new Set([
    ...Object.keys(current),
    ...Object.keys(original),
  ])) {
    if (!valuesEqual(current[key], original[key])) dirty[key] = current[key];
  }
  internalsOf(instance).preSave = original;
  const lock = lockGuardOf(bound, binding, original);
  let wrote = false;
  if (Object.keys(dirty).length > 0) {
    await executeMapped(async () => {
      // The encoding half of the attribute pipeline runs on update too.
      prepareWrite(bound, dirty);
      await fire(bound, "beforeSave", dirty);
      await fire(bound, "beforeUpdate", dirty);
      const set = buildSet(binding, dirty);
      // Nothing to write (all-undefined diff): no SQL, no after hooks.
      if (Object.keys(set).length === 0) return;
      const next = lock !== undefined ? nextLockValue(lock) : undefined;
      if (lock !== undefined)
        set[lock.column] = toDriver(next, binding.kinds.get(lock.column));
      stampUpdatedAt(bound, binding, set);
      const rows = await executeUpdate(
        binding,
        set,
        whereOf(binding, instance, lock)
      );
      if (rows.length === 0) {
        if (lock !== undefined) throw conflictError(lock);
        return;
      }
      wrote = true;
      if (lock !== undefined && next !== undefined) {
        instance[lock.field] = next;
        dirty[lock.field] = next;
      }
      await fire(bound, "afterUpdate", dirty, original);
      await fire(bound, "afterSave", dirty);
    });
  }
  if (wrote && bound.ir.options.timestamps && "updatedAt" in instance)
    instance["updatedAt"] = new Date();
  internalsOf(instance).original = snapshot(instance, bound);
  return instance;
}

/** INSERT path for a new instance (stamps timestamps, hydrates RETURNING). */
async function insertNew(
  instance: AnyInstance,
  bound: BoundModel,
  binding: PersistBinding
): Promise<AnyInstance> {
  const data = prepareWrite(
    bound,
    filterInput(bound, pickData(instance, bound))
  );
  stampDefaults(bound, data);
  if (bound.ir.options.timestamps) {
    const now = new Date();
    if (data["createdAt"] === undefined) data["createdAt"] = now;
    data["updatedAt"] = now;
  }
  const row = await executeMapped(async () => {
    await fire(bound, "beforeSave", data);
    await fire(bound, "beforeCreate", data);
    const values: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) {
      const column = binding.columns.get(key);
      if (column !== undefined)
        values[column] = toDriver(value, binding.kinds.get(column));
    }
    const inserted = await getDb()
      .insertInto(binding.table)
      .values(values)
      .returningAll()
      .executeTakeFirstOrThrow();
    const hydrated = hydrateRow(
      binding,
      binding.kinds,
      inserted as Record<string, unknown>
    );
    applyReadCasts(bound.casts, hydrated);
    await fire(bound, "afterCreate", hydrated);
    await fire(bound, "afterSave", hydrated);
    return hydrated;
  });
  Object.assign(instance, row);
  internalsOf(instance).exists = true;
  internalsOf(instance).original = snapshot(instance, bound);
  internalsOf(instance).preSave = undefined;
  return instance;
}

export async function persistUpdate(
  instance: AnyInstance,
  data: Record<string, unknown>
): Promise<AnyInstance> {
  Object.assign(instance, filterInput(internalsOf(instance).bound, data));
  return instance.save();
}

export async function persistDelete(instance: AnyInstance): Promise<boolean> {
  const { bound } = internalsOf(instance);
  const binding = resolveBinding(bound);
  assertKeyed(binding, instance);
  const lock = lockGuardOf(bound, binding, internalsOf(instance).original);
  return transaction(() =>
    executeMapped(async () => {
      await fire(bound, "beforeDelete", snapshot(instance, bound));
      const wheres = whereOf(binding, instance, lock);
      if (
        bound.ir.options.softDelete &&
        binding.softDeleteColumn !== undefined
      ) {
        const now = new Date();
        const rows = await executeUpdate(
          binding,
          { [binding.softDeleteColumn]: now },
          wheres
        );
        assertNotStale(rows, lock);
        if (rows.length > 0) {
          instance["deletedAt"] = now;
          internalsOf(instance).original = snapshot(instance, bound);
        }
      } else {
        const rows = await executeDelete(binding, wheres);
        assertNotStale(rows, lock);
        if (rows.length > 0) internalsOf(instance).exists = false;
      }
      await fire(bound, "afterDelete", snapshot(instance, bound));
      return true;
    })
  );
}

export async function persistForceDelete(
  instance: AnyInstance
): Promise<boolean> {
  const { bound } = internalsOf(instance);
  const binding = resolveBinding(bound);
  assertKeyed(binding, instance);
  const lock = lockGuardOf(bound, binding, internalsOf(instance).original);
  return transaction(() =>
    executeMapped(async () => {
      await fire(bound, "beforeForceDelete", snapshot(instance, bound));
      // Bypass the soft-delete scope: force-deleting a trashed row must work.
      const rows = await executeDelete(
        binding,
        whereOf(binding, instance, lock),
        true
      );
      assertNotStale(rows, lock);
      internalsOf(instance).exists = false;
      await fire(bound, "afterForceDelete", snapshot(instance, bound));
      return true;
    })
  );
}

export async function persistRestore(
  instance: AnyInstance
): Promise<AnyInstance> {
  const { bound } = internalsOf(instance);
  const binding = resolveBinding(bound);
  assertKeyed(binding, instance);
  if (binding.softDeleteColumn === undefined) return instance;
  const lock = lockGuardOf(bound, binding, internalsOf(instance).original);
  await transaction(() =>
    executeMapped(async () => {
      await fire(bound, "beforeRestore", snapshot(instance, bound));
      // Bypass the soft-delete scope: the row is trashed by definition.
      const rows = await executeUpdate(
        binding,
        { [binding.softDeleteColumn as string]: null },
        whereOf(binding, instance, lock),
        true
      );
      assertNotStale(rows, lock);
      await fire(bound, "afterRestore", snapshot(instance, bound));
    })
  );
  instance["deletedAt"] = null;
  internalsOf(instance).original = snapshot(instance, bound);
  return instance;
}
