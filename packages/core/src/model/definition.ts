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

/** The top-level model IR — the frozen contract downstream consumers read. */
export interface ModelDefinition {
  irVersion: typeof MODEL_IR_VERSION;
  fields: Record<string, FieldDefinition>;
  relations: Record<string, RelationDefinition>;
  indexes: IndexDefinition[];
  options: ModelOptions;
  hooks: HookDefinition[];
  scopes: ScopeDefinition[];
}
