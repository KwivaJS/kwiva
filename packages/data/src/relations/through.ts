// hasOneThrough / hasManyThrough loader — parent → through → target in two
// batched reads (one on the through table, one on the target table).
//
// `firstKey` (FK on the through model → parent) and `secondKey` (FK on the
// target → through model) default to the `{singular_table}_id` convention.

import pluralize from "pluralize";
import type { RelationDefinition } from "@kwivajs/core";

import { boundOf, type BoundModel } from "../model/define-model";
import { resolveModel } from "../model/register";
import { emptyState, runSelect, type ResolvedBinding } from "../query/compiler";
import { columnName, fkColumn } from "../query/naming";
import { getDb } from "../runtime";
import { applyLoadFilter } from "./constraints";
import type { SubFilter } from "./plans";
import { distinct, pkFieldOf, tableOf } from "./shared";

export async function loadThrough(
  bound: BoundModel,
  binding: ResolvedBinding,
  rel: RelationDefinition,
  parents: Array<Record<string, unknown>>,
  tenantId?: string,
  filter?: SubFilter
): Promise<Map<number, unknown>> {
  const through = boundOf(resolveModel(rel.throughModel ?? ""));
  if (through === undefined || through.table === undefined) {
    throw new Error(
      `relation through model "${rel.throughModel ?? ""}" is not registered`
    );
  }
  const parentPk = pkFieldOf(bound);
  const throughPk = pkFieldOf(through);
  const throughPkCol = columnName(throughPk);
  const firstCol = rel.firstKey ?? fkColumn(pluralize.singular(tableOf(bound)));
  const secondCol =
    rel.secondKey ?? fkColumn(pluralize.singular(tableOf(through)));

  const pks = distinct(parents.map((parent) => parent[parentPk]));
  const throughRows =
    pks.length === 0
      ? []
      : ((await getDb()
          .selectFrom(tableOf(through))
          .select([firstCol, throughPkCol])
          .where(firstCol, "in", pks)
          .execute()) as Array<Record<string, unknown>>);

  const parentByThrough = new Map<unknown, unknown>();
  for (const row of throughRows) {
    parentByThrough.set(row[throughPkCol], row[firstCol]);
  }

  const grouping = await fetchTargets(
    binding,
    secondCol,
    parentByThrough,
    throughRows.map((row) => row[throughPkCol]),
    tenantId,
    filter
  );
  const rows = new Map<number, unknown>();
  parents.forEach((parent, index) => {
    const list = grouping.get(parent[parentPk]) ?? [];
    rows.set(index, rel.type === "hasOneThrough" ? (list[0] ?? null) : list);
  });
  return rows;
}

/** Load targets for the through ids, grouped by owning parent id. */
async function fetchTargets(
  binding: ResolvedBinding,
  secondCol: string,
  parentByThrough: Map<unknown, unknown>,
  throughIds: unknown[],
  tenantId?: string,
  filter?: SubFilter
): Promise<Map<unknown, Array<Record<string, unknown>>>> {
  const grouping = new Map<unknown, Array<Record<string, unknown>>>();
  const ids = distinct(throughIds);
  if (ids.length === 0) return grouping;
  const groupKey = binding.fields.get(secondCol) ?? columnName(secondCol);
  const state = emptyState();
  state.wheres = [
    { kind: "in", field: secondCol, values: ids, negate: false, raw: true },
  ];
  if (tenantId !== undefined) state.tenantId = tenantId;
  applyLoadFilter(state, filter);
  for (const row of await runSelect(getDb(), binding, state)) {
    const parentId = parentByThrough.get(row[groupKey]);
    if (parentId === undefined) continue;
    const list = grouping.get(parentId);
    if (list !== undefined) list.push(row);
    else grouping.set(parentId, [row]);
  }
  return grouping;
}
