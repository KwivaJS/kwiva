// Hydration — snake_case rows → camelCase field-keyed objects + JS-type
// normalization, one funnel for `get/first/find/pluck/value` and the
// auto-exposed REST endpoints (kysely-pglite-bunsql.md D7).

import type { FieldKind } from "@kwivajs/core";

import type { ResolvedBinding } from "./compiler";

/** Normalize one raw driver value to its hydrated JS type. */
export function normalizeValue(
  kind: FieldKind | undefined,
  value: unknown
): unknown {
  if (value === null || value === undefined) return value;
  switch (kind) {
    case "bigint":
      return typeof value === "bigint"
        ? value
        : BigInt(value as string | number);
    case "date":
    case "dateTime":
      return value instanceof Date ? value : new Date(value as string);
    case "json":
      return typeof value === "string" ? (JSON.parse(value) as unknown) : value;
    case "vector":
      return parseVector(value);
    default:
      return value;
  }
}

/**
 * pgvector text form (`"[1,2,3]"`) → `number[]`. Drivers return the text
 * representation; an already-parsed array passes through.
 */
export function parseVector(value: unknown): unknown {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return value;
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed : value;
  } catch {
    return value;
  }
}

/** Map one result row to field keys (unknown columns pass through). */
export function hydrateRow(
  binding: ResolvedBinding,
  kinds: Map<string, FieldKind>,
  row: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [column, value] of Object.entries(row)) {
    const field = binding.fields.get(column) ?? column;
    out[field] = normalizeValue(kinds.get(column), value);
  }
  return out;
}

/** Field-name → kind map for normalization (IR fields only). */
export function kindsByColumn(
  fields: Record<string, { column: string; kind: FieldKind }>
): Map<string, FieldKind> {
  const map = new Map<string, FieldKind>();
  for (const f of Object.values(fields)) map.set(f.column, f.kind);
  return map;
}
