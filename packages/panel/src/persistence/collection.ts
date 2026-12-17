// One collection contract over either an internal Panel model (real database)
// or an in-memory array (tests / no database). Stores never write raw SQL.

import type { PanelScope } from "../scope";

export type { PanelScope };

export type PanelRow = Record<string, unknown>;

export interface PanelFilter extends PanelScope {
  readonly id?: string;
  readonly userId?: string;
  readonly key?: string;
  readonly resource?: string;
  readonly resourceId?: string;
  readonly action?: string;
  readonly actor?: string;
  readonly idempotencyKey?: string;
  readonly status?: string;
  readonly limit?: number;
  readonly orderBy?: string;
  readonly direction?: "asc" | "desc";
  /** Any other column used as an equality filter. */
  readonly [field: string]: unknown;
}

export interface PanelCollection {
  list(filter?: PanelFilter): Promise<PanelRow[]>;
  first(filter: PanelFilter): Promise<PanelRow | undefined>;
  add(values: PanelRow): Promise<PanelRow>;
  patch(id: string, values: PanelRow): Promise<number>;
  remove(id: string): Promise<number>;
}

const CONTROL = new Set(["limit", "orderBy", "direction"]);

function whereEntries(filter: PanelFilter): Array<[string, unknown]> {
  return Object.entries(filter).filter(
    ([key, value]) => !CONTROL.has(key) && value !== undefined
  );
}

/** Model instances expose `toJSON`; plain rows pass through. */
export function plainRow(row: unknown): PanelRow {
  if (row === null || typeof row !== "object") return {};
  const toJSON = (row as { toJSON?: unknown }).toJSON;
  if (typeof toJSON === "function") {
    return (toJSON as () => PanelRow).call(row);
  }
  return row as PanelRow;
}

function sortRows(rows: PanelRow[], filter: PanelFilter): PanelRow[] {
  if (filter.orderBy === undefined) return rows;
  const field = filter.orderBy;
  const direction = filter.direction ?? "desc";
  return [...rows].sort((a, b) => {
    const left = String(a[field] ?? "");
    const right = String(b[field] ?? "");
    return direction === "asc"
      ? left.localeCompare(right)
      : right.localeCompare(left);
  });
}

/** In-memory collection with the same filtering semantics as the model one. */
export function createMemoryCollection(
  seed: readonly PanelRow[] = []
): PanelCollection {
  const rows: PanelRow[] = seed.map((row) => ({ ...row }));
  const matching = (filter: PanelFilter = {}): PanelRow[] => {
    const entries = whereEntries(filter);
    return sortRows(
      rows.filter((row) => entries.every(([key, value]) => row[key] === value)),
      filter
    );
  };
  return {
    async list(filter = {}) {
      const found = matching(filter);
      const page =
        filter.limit === undefined ? found : found.slice(0, filter.limit);
      return page.map((row) => ({ ...row }));
    },
    async first(filter) {
      const row = matching(filter)[0];
      return row === undefined ? undefined : { ...row };
    },
    async add(values) {
      const row: PanelRow = {
        ...values,
        id: values["id"] ?? crypto.randomUUID(),
        createdAt: values["createdAt"] ?? new Date().toISOString(),
      };
      rows.push(row);
      return { ...row };
    },
    async patch(id, values) {
      const row = rows.find((entry) => entry["id"] === id);
      if (row === undefined) return 0;
      Object.assign(row, values);
      return 1;
    },
    async remove(id) {
      const index = rows.findIndex((entry) => entry["id"] === id);
      if (index < 0) return 0;
      rows.splice(index, 1);
      return 1;
    },
  };
}

/** The subset of model statics a collection needs (structural, no engines). */
interface QueryChain {
  where(field: string, value: unknown): QueryChain;
  orderBy(field: string, direction?: "asc" | "desc"): QueryChain;
  limit(count: number): QueryChain;
  get(): Promise<unknown[]>;
  first(): Promise<unknown>;
  create(values: PanelRow): Promise<unknown>;
  update(values: PanelRow): Promise<number>;
  delete(): Promise<number>;
}

/** Database-backed collection over one internal model. */
export function createDataCollection(model: object): PanelCollection {
  const root = model as unknown as QueryChain;
  const filtered = (filter: PanelFilter): QueryChain => {
    let chain = root;
    for (const [key, value] of whereEntries(filter)) {
      chain = chain.where(key, value);
    }
    if (filter.orderBy !== undefined) {
      chain = chain.orderBy(filter.orderBy, filter.direction ?? "desc");
    }
    if (filter.limit !== undefined) chain = chain.limit(filter.limit);
    return chain;
  };
  return {
    async list(filter = {}) {
      return (await filtered(filter).get()).map(plainRow);
    },
    async first(filter) {
      const row = await filtered({ ...filter, limit: 1 }).first();
      return row === undefined || row === null ? undefined : plainRow(row);
    },
    async add(values) {
      return plainRow(await root.create(values));
    },
    async patch(id, values) {
      return root.where("id", id).update(values);
    },
    async remove(id) {
      return root.where("id", id).delete();
    },
  };
}
