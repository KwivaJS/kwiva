// The row-store seam behind the audit log (ADR-0142). Deliberately the same
// tiny shape as a Panel collection so Panel can pass its collection directly;
// the database adapter over the audit model lives in `model.ts`.

/** One stored event row; required keys are documented by `rowOf`. */
export type AuditRow = Record<string, unknown>;

/** Equality filters plus list controls, mirroring the query builder subset. */
export interface AuditStoreFilter {
  readonly tenantId?: string;
  readonly id?: string;
  readonly limit?: number;
  readonly orderBy?: string;
  readonly direction?: "asc" | "desc";
  readonly [field: string]: unknown;
}

/** Minimal persistence contract: append, read, delete (never update). */
export interface AuditRowStore {
  list(filter?: AuditStoreFilter): Promise<AuditRow[]>;
  first(filter: AuditStoreFilter): Promise<AuditRow | undefined>;
  add(values: AuditRow): Promise<AuditRow>;
  remove(id: string): Promise<number>;
}

const CONTROL = new Set(["limit", "orderBy", "direction"]);

/** Equality fields of a filter (list controls removed). */
export function whereEntries(
  filter: AuditStoreFilter
): Array<[string, unknown]> {
  return Object.entries(filter).filter(
    ([key, value]) => !CONTROL.has(key) && value !== undefined
  );
}

/** Sort rows by one column (numbers numerically, everything else as strings). */
export function sortRows(
  rows: AuditRow[],
  filter: AuditStoreFilter
): AuditRow[] {
  if (filter.orderBy === undefined) return rows;
  const field = filter.orderBy;
  const direction = filter.direction ?? "desc";
  return [...rows].sort((a, b) => {
    const left = a[field];
    const right = b[field];
    const order =
      typeof left === "number" && typeof right === "number"
        ? left - right
        : String(left ?? "").localeCompare(String(right ?? ""));
    return direction === "asc" ? order : -order;
  });
}

/** Apply equality predicates then list controls. */
export function selectRows(
  rows: readonly AuditRow[],
  filter: AuditStoreFilter = {}
): AuditRow[] {
  const entries = whereEntries(filter);
  const found = rows.filter((row) =>
    entries.every(([key, value]) => row[key] === value)
  );
  const sorted = sortRows(found, filter);
  return filter.limit === undefined ? sorted : sorted.slice(0, filter.limit);
}
