// In-memory audit store: tests, galleries and apps without a database.

import {
  selectRows,
  type AuditRow,
  type AuditRowStore,
  type AuditStoreFilter,
} from "./store";

export function createMemoryAuditStore(
  seed: readonly AuditRow[] = []
): AuditRowStore {
  const rows: AuditRow[] = seed.map((row) => ({ ...row }));
  return {
    async list(filter = {}) {
      return selectRows(rows, filter).map((row) => ({ ...row }));
    },
    async first(filter) {
      const row = selectRows(rows, { ...filter, limit: 1 })[0];
      return row === undefined ? undefined : { ...row };
    },
    async add(values) {
      const row: AuditRow = {
        ...values,
        id: values["id"] ?? crypto.randomUUID(),
        createdAt: values["createdAt"] ?? new Date().toISOString(),
      };
      rows.push(row);
      return { ...row };
    },
    async remove(id) {
      const index = rows.findIndex((row) => row["id"] === id);
      if (index < 0) return 0;
      rows.splice(index, 1);
      return 1;
    },
  };
}

export type { AuditRow, AuditRowStore, AuditStoreFilter };
