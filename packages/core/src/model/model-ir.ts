// Model IR — the frozen additive-only contract between @kwiva/core and
// @kwiva/data (ADR-0009, 10-database.md#model-ir-and-additive-only-rule).
//
// The IR is the serializable shape Eloquent-style model definitions compile
// to: fields, relations, indexes, options (mass assignment, serialization,
// soft deletes, timestamps, tenancy), hooks (the full Eloquent event set,
// Kwiva-named), and scopes.
//
// ⚠️ FROZEN: consumers build against these exported types. Adding a field
// kind, relation kind, hook name, option, or member is additive; renaming or
// removing an existing key requires an ADR amendment. The `const` name of a
// model is its identity — the IR carries no self-name; relations reference
// targets by their const name as a string.

/** Current IR version. Additive changes keep this value. */
export const MODEL_IR_VERSION = 1;

/** Storage-level field kinds (10-database.md field table, Postgres-only). */
export type FieldKind =
  | "id"
  | "uuid"
  | "string"
  | "text"
  | "integer"
  | "bigint"
  | "float"
  | "boolean"
  | "date"
  | "time"
  | "dateTime"
  | "enum"
  | "json";

/** Relation cardinality (Eloquent parity: belongsTo / hasOne / hasMany / manyToMany). */
export type RelationKind = "belongsTo" | "hasOne" | "hasMany" | "manyToMany";

/** Foreign-key referential action (Eloquent `foreignKey` delete semantics). */
export type OnDeleteAction = "cascade" | "setNull" | "restrict" | "noAction";

/** A single field in IR form. `name` is camelCase; `column` is snake_case. */
export interface FieldDefinition {
  /** Canonical camelCase field name (the key in the field builder's return). */
  name: string;
  /** snake_case column name (camelCase → snake_case, 10-database.md). */
  column: string;
  kind: FieldKind;
  nullable: boolean;
  hasDefault: boolean;
  /** Static default value (only meaningful when `hasDefault` is true). */
  default?: unknown;
  unique: boolean;
  indexed: boolean;
  primaryKey: boolean;
  /** Allowed values when `kind` is `"enum"`. */
  enumValues?: string[];
  /** Human-readable description (OpenAPI/Studio). */
  description?: string;
}

/** A model-to-model relationship. `target` is the target model's const name. */
export interface RelationDefinition {
  name: string;
  type: RelationKind;
  /** Target model const name (string reference). */
  target: string;
  /** FK nullable (belongsTo/hasOne). */
  nullable: boolean;
  /** Pivot table name (manyToMany). */
  through?: string;
  /** FK column override (default `{relation}_id`; Eloquent `foreignKey`). */
  foreignKey?: string;
  /** Local key on the target (default: target's primary key; Eloquent `localKey`). */
  localKey?: string;
  /** Referential action on the FK (default `cascade`). */
  onDelete?: OnDeleteAction;
}

/** A database-level index definition. */
export interface IndexDefinition {
  columns: string[];
  unique: boolean;
  /** Optional index name (defaults to a generated name). */
  name?: string;
}

/**
 * Lifecycle hooks — the full Eloquent event set, Kwiva-named. Eloquent
 * `retrieved` → `afterFind`, `creating/created` → `beforeCreate`/`afterCreate`,
 * `forceDeleting/forceDeleted` → `beforeForceDelete`/`afterForceDelete`, etc.
 */
export type ModelHook =
  | "beforeCreate"
  | "afterCreate"
  | "beforeUpdate"
  | "afterUpdate"
  | "beforeSave"
  | "afterSave"
  | "beforeDelete"
  | "afterDelete"
  | "beforeRestore"
  | "afterRestore"
  | "beforeForceDelete"
  | "afterForceDelete"
  | "beforeFind"
  | "afterFind";

/** A declared lifecycle hook (name only in the frozen IR; the handler lives
 *  on the runtime model in @kwiva/data). */
export interface HookDefinition {
  name: ModelHook;
}

/** A declared local query scope (name only; the query fn lives in @kwiva/data). */
export interface ScopeDefinition {
  name: string;
}

/**
 * Normalized model-level options — explicit booleans for a complete shape.
 * Mirrors Eloquent's model contract: `$fillable`/`$guarded` (mass assignment),
 * `$hidden`/`$visible`/`$appends` (serialization), `$timestamps`, soft deletes,
 * and Kwiva's tenancy/permission additions.
 */
export interface ModelOptions {
  /** Inject `createdAt`/`updatedAt` columns (Eloquent `$timestamps`). */
  timestamps: boolean;
  /** Inject a `deletedAt` column for soft-delete support (Eloquent `SoftDeletes`). */
  softDelete: boolean;
  /** Inject `createdBy`/`updatedBy` audit columns. */
  audit: boolean;
  /** Column name used for tenancy scoping. */
  tenantField?: string;
  /** Permission namespace for generated routes and Studio. */
  permission?: string;
  /** Mass-assignment allowlist (Eloquent `$fillable`); all fields when absent. */
  fillable?: string[];
  /** Mass-assignment denylist (Eloquent `$guarded`); wins over `fillable`. */
  guarded?: string[];
  /** Fields stripped from serialized output (Eloquent `$hidden`). */
  hidden?: string[];
  /** When non-empty, only these fields are serialized (Eloquent `$visible`). */
  visible?: string[];
  /** Computed fields always included in serialized output (Eloquent `$appends`). */
  appends?: string[];
  /** Computed/derived field names (runtime accessors live in @kwiva/data). */
  computed?: string[];
  /** Composite UNIQUE constraints (each inner array is a set of columns). */
  uniques?: string[][];
  /** When `false`, no REST routes are generated for this model. */
  routes: boolean;
  /** Primary-key field name (default `"id"`). */
  primaryKey?: string;
}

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

/** camelCase → snake_case (10-database.md: model fields are camelCase,
 *  columns are snake_case, translated by the framework). */
export function toSnakeCase(name: string): string {
  return name
    .replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`)
    .replace(/^_/, "");
}
