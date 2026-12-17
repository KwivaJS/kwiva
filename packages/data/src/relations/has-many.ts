// hasMany / hasOne loader — one `whereIn` on the target FK column.

import { getDb } from "../runtime";
import type { BoundModel } from "../model/define-model";
import type { ResolvedBinding } from "../query/compiler";
import { emptyState, runSelect } from "../query/compiler";
import { applyLoadFilter } from "./constraints";
import type { SubFilter } from "./plans";
import { inverseFkColumn, pkFieldOf } from "./shared";

export async function loadHasMany(
  bound: BoundModel,
  target: BoundModel,
  binding: ResolvedBinding,
  relName: string,
  type: "hasMany" | "hasOne",
  parents: Array<Record<string, unknown>>,
  tenantId?: string,
  filter?: SubFilter
): Promise<Map<number, unknown>> {
  const rows = new Map<number, unknown>();
  const fkCol = inverseFkColumn(bound, target, relName);
  const parentPk = pkFieldOf(bound);
  const pks = [
    ...new Set(
      parents
        .map((p) => p[parentPk])
        .filter((v) => v !== null && v !== undefined)
    ),
  ];
  const grouped = new Map<unknown, Array<Record<string, unknown>>>();
  // Group by FIELD key: rows are hydrated (field-keyed), the FK is a column.
  const groupKey = binding.fields.get(fkCol) ?? fkCol;
  if (pks.length > 0) {
    const state = emptyState();
    state.wheres = [
      { kind: "in", field: fkCol, values: pks, negate: false, raw: true },
    ];
    if (tenantId !== undefined) state.tenantId = tenantId;
    applyLoadFilter(state, filter);
    for (const row of await runSelect(getDb(), binding, state)) {
      const key = row[groupKey];
      const list = grouped.get(key);
      if (list !== undefined) list.push(row);
      else grouped.set(key, [row]);
    }
  }
  parents.forEach((parent, index) => {
    const list = grouped.get(parent[parentPk]) ?? [];
    rows.set(index, type === "hasOne" ? (list[0] ?? null) : list);
  });
  return rows;
}
