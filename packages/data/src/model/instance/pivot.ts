// Pivot writes for manyToMany handles: attach / detach / sync / toggle.
//
// The handle resolves the pivot table and FK columns through the same
// `pivotOf` helper as the loader, so reads and writes can never disagree.
// Extra pivot columns are whatever the caller passes (typed by `withPivot`);
// the pivot table owns their existence.

import { getDb, transaction } from "../../runtime";
import { pivotOf, pkFieldOf, targetBinding } from "../../relations/shared";
import type {
  ManyToManyHandle,
  PivotSyncResult,
  PivotToggleResult,
} from "./base";
import { internalsOf } from "./internals";

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyQb = any;

interface PivotContext {
  table: string;
  parentCol: string;
  targetCol: string;
  parentId: unknown;
}

function contextOf(
  instance: Record<string, unknown>,
  relName: string
): PivotContext {
  const { bound } = internalsOf(instance);
  const { rel, target } = targetBinding(bound, relName);
  if (rel.type !== "manyToMany") {
    throw new Error(
      `pivot writes require a manyToMany relation ("${relName}" is ${rel.type})`
    );
  }
  const parentId = instance[pkFieldOf(bound)];
  if (parentId === null || parentId === undefined) {
    throw new Error(
      `cannot write the "${relName}" pivot of an unsaved instance`
    );
  }
  return { ...pivotOf(bound, target, rel, relName), parentId };
}

function toIds(ids: string | string[]): string[] {
  return [...new Set(Array.isArray(ids) ? ids : [ids])];
}

async function attachRows<P extends Record<string, unknown>>(
  ctx: PivotContext,
  ids: string | string[],
  pivot?: Partial<P>
): Promise<void> {
  const list = toIds(ids);
  if (list.length === 0) return;
  // Spread the pivot first: the FK pair is never overridable by payload data.
  const values = list.map((id) => ({
    ...pivot,
    [ctx.parentCol]: ctx.parentId,
    [ctx.targetCol]: id,
  }));
  await (getDb() as AnyQb)
    .insertInto(ctx.table)
    .values(values)
    .onConflict((oc: AnyQb) =>
      oc.columns([ctx.parentCol, ctx.targetCol]).doNothing()
    )
    .execute();
}

async function detachRows(
  ctx: PivotContext,
  ids?: string | string[]
): Promise<number> {
  let query = (getDb() as AnyQb)
    .deleteFrom(ctx.table)
    .where(ctx.parentCol, "=", ctx.parentId);
  if (ids !== undefined) query = query.where(ctx.targetCol, "in", toIds(ids));
  const result = await query.executeTakeFirst();
  return Number(result?.numDeletedRows ?? 0);
}

/** Current target ids linked to the parent (string-normalized). */
async function currentIds(ctx: PivotContext): Promise<string[]> {
  const rows = (await (getDb() as AnyQb)
    .selectFrom(ctx.table)
    .select(ctx.targetCol)
    .where(ctx.parentCol, "=", ctx.parentId)
    .execute()) as Array<Record<string, unknown>>;
  return rows.map((row) => String(row[ctx.targetCol]));
}

async function syncRows<P extends Record<string, unknown>>(
  instance: Record<string, unknown>,
  relName: string,
  ids: string[],
  pivot?: Partial<P>
): Promise<PivotSyncResult> {
  return transaction(async () => {
    const ctx = contextOf(instance, relName);
    const desired = toIds(ids);
    const desiredSet = new Set(desired);
    const currentSet = new Set(await currentIds(ctx));
    const detached = [...currentSet].filter((id) => !desiredSet.has(id));
    const attached = desired.filter((id) => !currentSet.has(id));
    const kept = desired.filter((id) => currentSet.has(id));
    if (detached.length > 0) await detachRows(ctx, detached);
    if (attached.length > 0) await attachRows(ctx, attached, pivot);
    const updated =
      pivot !== undefined && Object.keys(pivot).length > 0 ? kept : [];
    if (updated.length > 0) {
      await (getDb() as AnyQb)
        .updateTable(ctx.table)
        .set(pivot)
        .where(ctx.parentCol, "=", ctx.parentId)
        .where(ctx.targetCol, "in", updated)
        .execute();
    }
    return { attached, detached, updated };
  });
}

async function toggleRows<P extends Record<string, unknown>>(
  instance: Record<string, unknown>,
  relName: string,
  ids: string | string[],
  pivot?: Partial<P>
): Promise<PivotToggleResult> {
  return transaction(async () => {
    const ctx = contextOf(instance, relName);
    const list = toIds(ids);
    const current = new Set(await currentIds(ctx));
    const attached = list.filter((id) => !current.has(id));
    const detached = list.filter((id) => current.has(id));
    if (attached.length > 0) await attachRows(ctx, attached, pivot);
    if (detached.length > 0) await detachRows(ctx, detached);
    return { attached, detached };
  });
}

/** Build the manyToMany handle for one instance (`load` is injected). */
export function makeManyToManyHandle(
  instance: Record<string, unknown>,
  relName: string,
  load: () => Promise<unknown>
): ManyToManyHandle {
  return {
    load,
    // async arrows: an unsaved instance rejects instead of throwing sync.
    attach: async (ids, pivot) => {
      await attachRows(contextOf(instance, relName), ids, pivot);
    },
    detach: async (ids) => detachRows(contextOf(instance, relName), ids),
    sync: (ids, pivot) => syncRows(instance, relName, ids, pivot),
    toggle: (ids, pivot) => toggleRows(instance, relName, ids, pivot),
  };
}
