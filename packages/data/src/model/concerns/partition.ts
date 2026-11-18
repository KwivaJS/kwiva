// Factory-output partitioning: fields vs relations, and the implicit PK.

import { isRelationBuilder, makeFieldsApi } from "../fields";
import type { FieldBuilder, RelationBuilder } from "../fields";
import type { RelationKind } from "@kwiva/core";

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

/** Inject an implicit uuid PK when the model declares none. */
export function ensureImplicitPk(
  fields: Record<string, FieldBuilder<unknown, boolean, boolean>>
): void {
  if (!Object.values(fields).some((b) => b.desc.primaryKey)) {
    fields["id"] = makeFieldsApi().id() as FieldBuilder<
      unknown,
      boolean,
      boolean
    >;
  }
}
