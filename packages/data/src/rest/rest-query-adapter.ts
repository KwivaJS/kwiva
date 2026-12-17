// Bridge between the engine-free REST plan and the typed query builder.
// Kept separate from the parser so both files stay inside the size budget.
//
// The query builder is immutable: every method returns a NEW builder. The
// adapter therefore tracks the latest builder and exposes it via `builder()`;
// callers must take that final value instead of the original query.

import type { QueryOperator } from "./parse-rest-query";

export type MutableBuilder = {
  /** The builder after every method call so far. */
  builder(): unknown;
  where(field: string, value: unknown): unknown;
  whereOp(field: string, op: string, value: unknown): unknown;
  whereIn(field: string, values: unknown): unknown;
  whereNull(field: string): unknown;
  whereNotNull(field: string): unknown;
  whereGroup(callback: (query: MutableBuilder) => void): unknown;
  orWhere(field: string, value: unknown): unknown;
  orWhereOp(field: string, op: string, value: unknown): unknown;
  orderBy(field: string, direction?: "asc" | "desc"): unknown;
  with(relation: string): unknown;
  select(...fields: string[]): unknown;
  withTrashed(): unknown;
  onlyTrashed(): unknown;
  search(term: string): unknown;
  whereHas(
    relation: string,
    callback: (query: MutableBuilder) => void
  ): unknown;
};

export const COMPARISONS: Partial<Record<QueryOperator, string>> = {
  gte: ">=",
  lte: "<=",
  gt: ">",
  lt: "<",
  ne: "<>",
};

/** Escape LIKE wildcards so a user term is matched literally. */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function ref(field: string): (f: Record<string, string>) => string {
  return (f) => f[field] as string;
}

/** Bridge the minimal rest surface onto the typed builder's real methods. */
export function adapt(initial: any): MutableBuilder {
  let query = initial;
  const step = (run: (builder: any) => any): any => {
    const next = run(query);
    if (next !== undefined && next !== null) query = next;
    return query;
  };
  return {
    builder: () => query,
    where: (field, value) => step((q) => q.where(ref(field), value)),
    whereOp: (field, op, value) => step((q) => q.where(ref(field), op, value)),
    whereIn: (field, values) => step((q) => q.whereIn(ref(field), values)),
    whereNull: (field) => step((q) => q.whereNull(ref(field))),
    whereNotNull: (field) => step((q) => q.whereNotNull(ref(field))),
    whereGroup: (callback) =>
      step((q) =>
        q.where((inner: any) => {
          const nested = adapt(inner);
          callback(nested);
          return nested.builder();
        })
      ),
    orWhere: (field, value) => step((q) => q.orWhere(ref(field), value)),
    orWhereOp: (field, op, value) =>
      step((q) => q.orWhere(ref(field), op, value)),
    orderBy: (field, direction) =>
      step((q) => q.orderBy(ref(field), direction)),
    with: (relation) => step((q) => q.with(relation)),
    select: (...fields) => step((q) => q.select(...fields.map(ref))),
    withTrashed: () => step((q) => q.withTrashed()),
    onlyTrashed: () => step((q) => q.onlyTrashed()),
    search: (term) => step((q) => q.search(term)),
    whereHas: (relation, callback) =>
      step((q) =>
        q.whereHas(relation, (inner: any) => {
          const nested = adapt(inner);
          callback(nested);
          return nested.builder();
        })
      ),
  };
}
