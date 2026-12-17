// belongsTo loader — one `whereIn` on the target PK (`{rel}Id` on the parent).

import { getDb } from "../runtime";
import type { BoundModel } from "../model/define-model";
import type { ResolvedBinding } from "../query/compiler";
import { emptyState, runSelect } from "../query/compiler";
import { applyLoadFilter } from "./constraints";
import type { SubFilter } from "./plans";
import { pkFieldOf } from "./shared";

export async function loadBelongsTo(
  target: BoundModel,
  binding: ResolvedBinding,
  relName: string,
  parents: Array<Record<string, unknown>>,
  tenantId?: string,
  filter?: SubFilter
): Promise<Map<number, unknown>> {
  const rows = new Map<number, unknown>();
  const fkKey = `${relName}Id`;
  const ids = [
    ...new Set(
      parents.map((p) => p[fkKey]).filter((v) => v !== null && v !== undefined)
    ),
  ];
  const byId = new Map<unknown, Record<string, unknown>>();
  if (ids.length > 0) {
    const state = emptyState();
    state.wheres = [
      {
        kind: "in",
        field: pkFieldOf(target),
        values: ids,
        negate: false,
        raw: false,
      },
    ];
    if (tenantId !== undefined) state.tenantId = tenantId;
    applyLoadFilter(state, filter);
    for (const row of await runSelect(getDb(), binding, state)) {
      byId.set(row[pkFieldOf(target)], row);
    }
  }
  parents.forEach((parent, index) => {
    rows.set(
      index,
      parent[fkKey] == null ? null : (byId.get(parent[fkKey]) ?? null)
    );
  });
  return rows;
}
