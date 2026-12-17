// REST access policy and row/field filtering shared by the route specs.
// Structural on purpose: the query builder is consumed through the small
// surface it exposes, never through engine types.

import { NotFoundError } from "@kwivajs/core";

import type { BoundModel, FieldsRecord } from "../model/define-model";
import type { QueryBuilder } from "../query/builder";

export interface RestAccess {
  /** Authenticated actor id; absent means anonymous. */
  actor?: string;
  /** Resolved tenant id; required when the model is tenant-scoped. */
  tenantId?: string;
  /** Auth-installed ability check. */
  can?: (ability: string) => boolean | Promise<boolean>;
  /** Optional per-field policy; absent means no field filtering. */
  fieldPolicy?: {
    can(action: "read" | "write", field: string): boolean;
  };
  /**
   * Query-level row scope (Panel `resource.scope`). Applied to list and count
   * queries before pagination, so it cannot be widened by a client filter.
   */
  scope?: (query: unknown) => unknown;
  /**
   * Row-level fallback (Panel `resource.authorizeRow`). Denied list rows are
   * dropped and the meta is marked `limited`; denied single rows are 404.
   */
  authorizeRow?: (row: unknown) => boolean;
}

/** Apply the optional query-level scope (Panel `resource.scope`). */
export function scoped<F extends FieldsRecord, R>(
  access: RestAccess,
  query: QueryBuilder<F, R>
): QueryBuilder<F, R> {
  return access.scope === undefined
    ? query
    : (access.scope(query) as QueryBuilder<F, R>);
}

/** Reject a row the policy does not authorize, without revealing it exists. */
export function checkRow(access: RestAccess, row: unknown): unknown {
  if (access.authorizeRow !== undefined && !access.authorizeRow(row)) {
    throw new NotFoundError("No record found");
  }
  return row;
}

export function serialize(row: unknown, access?: RestAccess): unknown {
  const value = (row as { toJSON(): unknown }).toJSON();
  const policy = access?.fieldPolicy;
  if (policy === undefined || typeof value !== "object" || value === null)
    return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(([key]) =>
      policy.can("read", key)
    )
  );
}

/** Field kinds that are never filterable/sortable/selectable or serialized. */
const NON_QUERYABLE_KINDS: ReadonlySet<string> = new Set(["vector"]);

/**
 * Serialize a row without vector fields. Vectors are never part of the REST
 * surface, so they must not leak into responses either; `.selectDistance()`
 * is the only way a distance appears in output.
 */
export function serializeRow(
  bound: BoundModel,
  row: unknown,
  access?: RestAccess
): unknown {
  const value = serialize(row, access);
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return value;
  }
  const vectors = new Set(
    Object.entries(bound.ir.fields)
      .filter(([, field]) => NON_QUERYABLE_KINDS.has(field.kind))
      .map(([name]) => name)
  );
  if (vectors.size === 0) return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(
      ([key]) => !vectors.has(key)
    )
  );
}

const SYSTEM_FIELDS = [
  "createdAt",
  "updatedAt",
  "deletedAt",
  "createdBy",
  "updatedBy",
];

function primaryKeyOf(bound: BoundModel): string {
  const field = Object.values(bound.ir.fields).find((f) => f.primaryKey);
  return field?.name ?? bound.ir.options.primaryKey ?? "id";
}

export function tenantFieldOf(bound: BoundModel): string | undefined {
  return bound.tenantField ?? bound.ir.options.tenantField;
}

/** Columns a request body may set: declared fields minus PK/system/tenant. */
function assignableFields(bound: BoundModel): Set<string> {
  const blocked = new Set<string>([primaryKeyOf(bound), ...SYSTEM_FIELDS]);
  const tenantField = tenantFieldOf(bound);
  if (tenantField !== undefined) blocked.add(tenantField);
  const allowed = new Set<string>();
  for (const [name, field] of Object.entries(bound.ir.fields)) {
    if (blocked.has(name) || blocked.has(field.column)) continue;
    allowed.add(name);
  }
  // Relation foreign keys are part of the model input surface.
  for (const relation of Object.values(bound.ir.relations)) {
    if (relation.type === "belongsTo") allowed.add(`${relation.name}Id`);
    else if (relation.type === "morphTo") {
      allowed.add(`${relation.name}Id`);
      allowed.add(`${relation.name}Type`);
    }
  }
  return allowed;
}

/** Drop unknown, primary-key, system, and tenant columns from a body. */
export function sanitizeBody(
  bound: BoundModel,
  body: unknown,
  access?: RestAccess
): Record<string, unknown> {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return {};
  }
  const allowed = assignableFields(bound);
  const policy = access?.fieldPolicy;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (!allowed.has(key)) continue;
    if (policy !== undefined && !policy.can("write", key)) continue;
    out[key] = value;
  }
  return out;
}
