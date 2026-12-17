// Small shared helpers for the Postgres grammar modules.

import type { ResolvedBinding } from "../compiler";

/** Synthetic binding for explicit-table sub-reads (refs are raw columns). */
export function subBinding(table: string): ResolvedBinding {
  return {
    table,
    columns: new Map(),
    fields: new Map(),
    kinds: new Map(),
    softDeleteColumn: undefined,
    tenantColumn: undefined,
    pkField: "id",
    pkColumn: "id",
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Fold connector-tagged expressions left-associatively. */
export function foldGroup(
  eb: any,
  items: Array<{ connector: "and" | "or"; expr: any }>
): any {
  let acc = items[0]?.expr;
  for (const item of items.slice(1)) {
    acc =
      item.connector === "or"
        ? eb.or([acc, item.expr])
        : eb.and([acc, item.expr]);
  }
  return acc;
}
