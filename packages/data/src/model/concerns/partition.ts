// Factory-output partitioning: fields vs relations, and the implicit PK.

import { toSnakeCase, type ModelDefinition } from "@kwivajs/core";

import { FieldBuilder, isRelationBuilder, makeFieldsApi } from "../fields";
import type { RelationBuilder } from "../fields";
import type { RelationKind } from "@kwivajs/core";

export interface PartitionedFields {
  fields: Record<string, FieldBuilder<unknown, boolean, boolean>>;
  relations: Record<string, RelationBuilder<RelationKind, boolean>>;
}

export function partitionFields(
  raw: Record<
    string,
    | FieldBuilder<unknown, boolean, boolean>
    | RelationBuilder<RelationKind, boolean>
  >
): PartitionedFields {
  const fields: Record<string, FieldBuilder<unknown, boolean, boolean>> = {};
  const relations: Record<string, RelationBuilder<RelationKind, boolean>> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (isRelationBuilder(value)) relations[key] = value;
    else fields[key] = value;
  }
  return { fields, relations };
}

/**
 * The one primary-key resolver: a flag on a field wins, then the explicit
 * `options.primaryKey`, then the conventional `id`. Reads, writes, relations
 * and DDL all resolve through this.
 */
export function primaryKeyField(ir: ModelDefinition): string {
  const flagged = Object.values(ir.fields).find((field) => field.primaryKey);
  return flagged?.name ?? ir.options.primaryKey ?? "id";
}

/**
 * The tenant field name (camelCase) for a model, resolving `options.tenantField`
 * against field names first and column spellings second. Throws when the
 * declared tenant field matches neither, instead of silently dropping the scope.
 */
export function tenantFieldOf(ir: ModelDefinition): string | undefined {
  const ref = ir.options.tenantField;
  if (ref === undefined) return undefined;
  if (ir.fields[ref] !== undefined) return ref;
  const match = Object.values(ir.fields).find((field) => field.column === ref);
  if (match !== undefined) return match.name;
  // belongsTo/morphTo foreign keys are implicit columns (see tableColumns).
  for (const relation of Object.values(ir.relations)) {
    if (relation.type !== "belongsTo" && relation.type !== "morphTo") continue;
    const fkField = `${relation.name}Id`;
    if (ref === fkField || ref === `${toSnakeCase(relation.name)}_id`) {
      return fkField;
    }
    if (relation.type === "morphTo" && ref === `${relation.name}Type`) {
      return ref;
    }
  }
  throw new Error(
    `tenantField "${ref}" does not match any field, relation key or column on model ` +
      `"${Object.keys(ir.fields).join(", ") || "(no fields)"}"`
  );
}

/**
 * Inject an implicit PK when the model declares none. An explicit
 * `options.primaryKey` is honoured: it names the PK field (an existing field
 * is promoted, a missing one is created). A field already declared as `id`
 * (e.g. `f.uuid()`) is promoted, never overwritten.
 */
export function ensureImplicitPk(
  fields: Record<string, FieldBuilder<unknown, boolean, boolean>>,
  primaryKey?: string
): void {
  const flagged = Object.entries(fields).find(
    ([, builder]) => builder.desc.primaryKey
  );
  if (primaryKey !== undefined) {
    const named = fields[primaryKey];
    if (named === undefined) {
      throw new Error(`primaryKey "${primaryKey}" does not name a field`);
    }
    if (named.desc.primaryKey) return;
    if (flagged !== undefined) {
      throw new Error(
        `primaryKey "${primaryKey}" conflicts with declared primary key "${flagged[0]}"`
      );
    }
    fields[primaryKey] = promote(named);
    return;
  }
  if (flagged !== undefined) return;
  const existing = fields["id"];
  fields["id"] =
    existing !== undefined
      ? promote(existing)
      : (makeFieldsApi().id() as FieldBuilder<unknown, boolean, boolean>);
}

function promote(
  builder: FieldBuilder<unknown, boolean, boolean>
): FieldBuilder<unknown, boolean, boolean> {
  return new FieldBuilder({ ...builder.desc, primaryKey: true });
}
