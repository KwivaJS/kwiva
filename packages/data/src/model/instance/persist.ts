// Persistence for instances: save/update/delete/forceDelete/restore.
//
// All paths funnel through the compiler (no builder import — avoids a
// runtime cycle).

import { getDb, transaction } from "../../runtime";
import {
  compileWriteBase,
  executeMapped,
  resolveBinding,
} from "../../query/compiler";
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

/** Fire one lifecycle hook with the model identity attached. */
function fire(
  bound: BoundModel,
  hook: ModelEvent["hook"],
  payload: Record<string, unknown> | Array<Record<string, unknown>>
): Promise<void> {
  return fireHooks(
    bound.hooks,
    hook,
    {},
    payload,
    bound.name ?? bound.table ?? "Model"
  );
}

/** Dirty-field UPDATE path for an already-persisted instance. */
async function updateExisting(
  instance: AnyInstance,
  bound: BoundModel,
  binding: PersistBinding
): Promise<AnyInstance> {
  const original = internalsOf(instance).original;
  const current = snapshot(instance, bound);
  const dirty: Record<string, unknown> = {};
  for (const key of new Set([
    ...Object.keys(current),
    ...Object.keys(original),
  ])) {
    if (!valuesEqual(current[key], original[key])) dirty[key] = current[key];
  }
  internalsOf(instance).preSave = { ...original };
  let wrote = false;
  if (Object.keys(dirty).length > 0) {
    await executeMapped(async () => {
      // The encoding half of the attribute pipeline runs on update too.
      prepareWrite(bound, dirty);
      await fire(bound, "beforeSave", dirty);
      await fire(bound, "beforeUpdate", dirty);
      const set: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(dirty)) {
        // `undefined` means "unset", never SQL NULL: an all-undefined diff
        // must not compile to `update "t" set where …`.
        if (value === undefined) continue;
        const column = binding.columns.get(key);
        if (column !== undefined) set[column] = toDriver(value);
      }
      if (Object.keys(set).length > 0) {
        if (bound.ir.options.timestamps && binding.columns.has("updatedAt")) {
          set[binding.columns.get("updatedAt") as string] = new Date();
        }
        await compileWriteBase(
          getDb(),
          binding,
          {
            wheres: pkWhere(binding, instance),
            orderBys: [],
            withs: [],
            joins: [],
          },
          "update"
        )
          .set(set)
          .execute();
        wrote = true;
      }
      await fire(bound, "afterUpdate", dirty);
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
      if (column !== undefined) values[column] = toDriver(value);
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
  return transaction(() =>
    executeMapped(async () => {
      await fire(bound, "beforeDelete", snapshot(instance, bound));
      if (
        bound.ir.options.softDelete &&
        binding.softDeleteColumn !== undefined
      ) {
        const now = new Date();
        await compileWriteBase(
          getDb(),
          binding,
          {
            wheres: pkWhere(binding, instance),
            orderBys: [],
            withs: [],
            joins: [],
          },
          "update"
        )
          .set({ [binding.softDeleteColumn]: now })
          .execute();
        instance["deletedAt"] = now;
        internalsOf(instance).original = snapshot(instance, bound);
      } else {
        await compileWriteBase(
          getDb(),
          binding,
          {
            wheres: pkWhere(binding, instance),
            orderBys: [],
            withs: [],
            joins: [],
          },
          "delete"
        ).execute();
        internalsOf(instance).exists = false;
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
  return transaction(() =>
    executeMapped(async () => {
      await fire(bound, "beforeForceDelete", snapshot(instance, bound));
      // Bypass the soft-delete scope: force-deleting a trashed row must work.
      await compileWriteBase(
        getDb(),
        binding,
        {
          wheres: pkWhere(binding, instance),
          orderBys: [],
          withs: [],
          joins: [],
          withTrashedFlag: true,
        },
        "delete"
      ).execute();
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
  if (binding.softDeleteColumn === undefined) return instance;
  await transaction(() =>
    executeMapped(async () => {
      await fire(bound, "beforeRestore", snapshot(instance, bound));
      // Bypass the soft-delete scope: the row is trashed by definition.
      await compileWriteBase(
        getDb(),
        binding,
        {
          wheres: pkWhere(binding, instance),
          orderBys: [],
          withs: [],
          joins: [],
          withTrashedFlag: true,
        },
        "update"
      )
        .set({ [binding.softDeleteColumn as string]: null })
        .execute();
      await fire(bound, "afterRestore", snapshot(instance, bound));
    })
  );
  delete instance["deletedAt"];
  internalsOf(instance).original = snapshot(instance, bound);
  return instance;
}
