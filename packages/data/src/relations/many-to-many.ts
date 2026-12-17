// manyToMany loader — pivot table read + one target `whereIn`.

import type { RelationDefinition } from "@kwivajs/core";

import { getDb } from "../runtime";
import type { BoundModel } from "../model/define-model";
import type { ResolvedBinding } from "../query/compiler";
import { emptyState, runSelect } from "../query/compiler";
import { applyLoadFilter } from "./constraints";
import type { SubFilter } from "./plans";
import { pivotOf, pkFieldOf } from "./shared";

export async function loadManyToMany(
  bound: BoundModel,
  target: BoundModel,
  binding: ResolvedBinding,
  rel: RelationDefinition,
  relName: string,
  parents: Array<Record<string, unknown>>,
  tenantId?: string,
  filter?: SubFilter
): Promise<Map<number, unknown>> {
  const rows = new Map<number, unknown>();
  const pivot = pivotOf(bound, target, rel, relName);
  const parentPk = pkFieldOf(bound);
  const targetPk = pkFieldOf(target);
  const pks = [
    ...new Set(
      parents
        .map((p) => p[parentPk])
        .filter((v) => v !== null && v !== undefined)
    ),
  ];
  if (pks.length === 0) {
    parents.forEach((_, index) => rows.set(index, []));
    return rows;
  }
  const pivotRows = (await getDb()
    .selectFrom(pivot.table)
    .selectAll()
    .where(pivot.parentCol, "in", pks)
    .execute()) as Array<Record<string, unknown>>;
  const targetIds = [...new Set(pivotRows.map((r) => r[pivot.targetCol]))];
  const byId = new Map<unknown, Record<string, unknown>>();
  if (targetIds.length > 0) {
    const state = emptyState();
    state.wheres = [
      {
        kind: "in",
        field: targetPk,
        values: targetIds,
        negate: false,
        raw: false,
      },
    ];
    if (tenantId !== undefined) state.tenantId = tenantId;
    applyLoadFilter(state, filter);
    for (const row of await runSelect(getDb(), binding, state))
      byId.set(row[targetPk], row);
  }
  const byParent = new Map<unknown, Array<Record<string, unknown>>>();
  for (const prow of pivotRows) {
    const targetRow = byId.get(prow[pivot.targetCol]);
    if (targetRow === undefined) continue;
    // The whole pivot row (FK pair included) rides along under `pivot`; that
    // keeps reads predictable even when the pivot has no extra columns. Copy
    // the target per link: one target may belong to several parents with
    // different pivot values, so the shared row must never be mutated.
    const linked = { ...targetRow, pivot: { ...prow } };
    const list = byParent.get(prow[pivot.parentCol]);
    if (list !== undefined) list.push(linked);
    else byParent.set(prow[pivot.parentCol], [linked]);
  }
  parents.forEach((parent, index) => {
    rows.set(index, byParent.get(parent[parentPk]) ?? []);
  });
  return rows;
}
