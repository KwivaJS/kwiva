// manyToMany loader — pivot table read + one target `whereIn`.

import pluralize from "pluralize";

import type { RelationDefinition } from "@kwiva/core";

import { getDb } from "../runtime";
import type { BoundModel } from "../model/define-model";
import type { ResolvedBinding } from "../query/compiler";
import { emptyState, runSelect } from "../query/compiler";
import { pivotTable } from "../query/naming";
import { tableOf } from "./shared";

export async function loadManyToMany(
  bound: BoundModel,
  target: BoundModel,
  binding: ResolvedBinding,
  rel: RelationDefinition,
  parents: Array<Record<string, unknown>>,
  tenantId?: string
): Promise<Map<number, unknown>> {
  const rows = new Map<number, unknown>();
  const pivot = rel.through ?? pivotTable(tableOf(bound), tableOf(target));
  const parentPk = bound.ir.options.primaryKey ?? "id";
  const targetPk = target.ir.options.primaryKey ?? "id";
  const parentCol = `${pluralize.singular(tableOf(bound))}_id`;
  const targetCol = `${pluralize.singular(tableOf(target))}_id`;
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
    .selectFrom(pivot)
    .selectAll()
    .where(parentCol, "in", pks)
    .execute()) as Array<Record<string, unknown>>;
  const targetIds = [...new Set(pivotRows.map((r) => r[targetCol]))];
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
    for (const row of await runSelect(getDb(), binding, state))
      byId.set(row[targetPk], row);
  }
  const byParent = new Map<unknown, Array<Record<string, unknown>>>();
  for (const prow of pivotRows) {
    const targetRow = byId.get(prow[targetCol]);
    if (targetRow === undefined) continue;
    const list = byParent.get(prow[parentCol]);
    if (list !== undefined) list.push(targetRow);
    else byParent.set(prow[parentCol], [targetRow]);
  }
  parents.forEach((parent, index) => {
    rows.set(index, byParent.get(parent[parentPk]) ?? []);
  });
  return rows;
}
