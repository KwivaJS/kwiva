// The audit table, owned by @kwivajs/audit (ADR-0142): exactly one audit table,
// `audit_events`. Panel mounts this model through `auditUnits()`; it never
// declares a second one. SQL stays in @kwivajs/data.

import { defineModel } from "@kwivajs/data";

import type { AuditRow, AuditRowStore, AuditStoreFilter } from "./store";
import { whereEntries } from "./store";

let cached: object | undefined;

/** The single audit model (created once; `bindName` is global). */
export function auditModel(): object {
  cached ??= defineModel(
    (f) => ({
      tenantId: f.string(),
      actor: f.string(),
      action: f.string(),
      subjectType: f.string(),
      subjectId: f.string().optional(),
      changes: f.json().optional(),
      requestId: f.string().optional(),
      ip: f.string().optional(),
      userAgent: f.text().optional(),
      at: f.dateTime(),
      // Per-tenant append order: the chain tail is `max(seq)`, never a
      // same-millisecond `at` tie.
      seq: f.integer(),
      prevHash: f.string(),
      hash: f.string(),
    }),
    { name: "audit_events", routes: false, timestamps: true }
  );
  return cached;
}

/** Model instances expose `toJSON`; plain rows pass through. */
export function plainRow(row: unknown): AuditRow {
  if (row === null || typeof row !== "object") return {};
  const toJSON = (row as { toJSON?: unknown }).toJSON;
  if (typeof toJSON === "function") {
    return (toJSON as () => AuditRow).call(row);
  }
  return row as AuditRow;
}

/** The model statics the store needs (structural, no engine types leak). */
interface QueryChain {
  where(field: string, value: unknown): QueryChain;
  orderBy(field: string, direction?: "asc" | "desc"): QueryChain;
  limit(count: number): QueryChain;
  get(): Promise<unknown[]>;
  first(): Promise<unknown>;
  create(values: AuditRow): Promise<unknown>;
  update(values: AuditRow): Promise<number>;
  delete(): Promise<number>;
}

/** Convert ISO strings back to Dates for dateTime columns on write. */
function modelValues(values: AuditRow): AuditRow {
  const out: AuditRow = { ...values };
  for (const key of ["at", "createdAt", "updatedAt"]) {
    const value = out[key];
    if (typeof value === "string") out[key] = new Date(value);
  }
  return out;
}

/** Database-backed audit store over `auditModel()` (or a bound copy). */
export function createModelAuditStore(
  model: object = auditModel()
): AuditRowStore {
  const root = model as unknown as QueryChain;
  const filtered = (filter: AuditStoreFilter): QueryChain => {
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
      return plainRow(await root.create(modelValues(values)));
    },
    async remove(id) {
      return root.where("id", id).delete();
    },
  };
}
