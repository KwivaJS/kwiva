// Compile option `indexes` + `uniques` into IR index definitions.

import type { IndexDefinition } from "@kwivajs/core";

export interface IndexOptions {
  indexes?: Array<{ columns: string[]; unique?: boolean; name?: string }>;
  uniques?: string[][];
}

export function buildIndexes(opts: IndexOptions): IndexDefinition[] {
  return [
    ...(opts.indexes ?? []).map((i) => ({
      columns: i.columns,
      unique: i.unique ?? false,
      ...(i.name !== undefined ? { name: i.name } : {}),
    })),
    ...(opts.uniques ?? []).map((columns) => ({ columns, unique: true })),
  ];
}
