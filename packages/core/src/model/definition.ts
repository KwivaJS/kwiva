// Model IR — the top-level frozen definition.

import type {
  FieldDefinition,
  IndexDefinition,
  RelationDefinition,
} from "./fields";
import type { HookDefinition, ScopeDefinition } from "./hooks";
import type { ModelOptions } from "./options";

/** Current IR version. Additive changes keep this value. */
export const MODEL_IR_VERSION = 1;

/**
 * FROZEN — additive-only cross-package contract (engineering standard rule 7;
 * v1 ORM scope, `docs/framework/10-database.md`). New fields may be added;
 * existing names and shapes must not change without an ADR amendment.
 */
export interface ModelDefinition {
  irVersion: typeof MODEL_IR_VERSION;
  fields: Record<string, FieldDefinition>;
  relations: Record<string, RelationDefinition>;
  indexes: IndexDefinition[];
  options: ModelOptions;
  hooks: HookDefinition[];
  scopes: ScopeDefinition[];
}
