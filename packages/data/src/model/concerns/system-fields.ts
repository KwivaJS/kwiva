// Inject framework system columns (timestamps / softDelete / audit).

import { makeFieldsApi } from "../fields";
import type { FieldBuilder } from "../fields";

export interface SystemFieldFlags {
  timestamps: boolean;
  softDelete: boolean;
  audit: boolean;
}

/** Add system columns unless the model already declared them. */
export function injectSystemFields(
  fields: Record<string, FieldBuilder<unknown, boolean, boolean>>,
  flags: SystemFieldFlags
): void {
  const api = makeFieldsApi();
  if (flags.timestamps) {
    if (fields["createdAt"] === undefined)
      fields["createdAt"] = api.dateTime() as FieldBuilder<
        unknown,
        boolean,
        boolean
      >;
    if (fields["updatedAt"] === undefined)
      fields["updatedAt"] = api.dateTime() as FieldBuilder<
        unknown,
        boolean,
        boolean
      >;
  }
  if (flags.softDelete && fields["deletedAt"] === undefined) {
    fields["deletedAt"] = api.dateTime().optional() as FieldBuilder<
      unknown,
      boolean,
      boolean
    >;
  }
  if (flags.audit) {
    if (fields["createdBy"] === undefined)
      fields["createdBy"] = api.uuid() as FieldBuilder<
        unknown,
        boolean,
        boolean
      >;
    if (fields["updatedBy"] === undefined)
      fields["updatedBy"] = api.uuid() as FieldBuilder<
        unknown,
        boolean,
        boolean
      >;
  }
}
