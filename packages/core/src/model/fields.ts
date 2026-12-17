// Model IR — fields, relations, indexes (the frozen storage contract).
// FROZEN — additive-only cross-package contract (engineering standard rule 7;
// v1 ORM scope freeze in `docs/framework/10-database.md`).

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
  | "json"
  | "vector";

/**
 * Relation cardinality (Eloquent parity). Beyond belongsTo / hasOne / hasMany /
 * manyToMany: `hasOneThrough`/`hasManyThrough` traverse an intermediate model,
 * and `morphTo`/`morphMany`/`morphToMany` are polymorphic (a `{name}_type`
 * column records the owning model).
 */
export type RelationKind =
  | "belongsTo"
  | "hasOne"
  | "hasMany"
  | "manyToMany"
  | "hasOneThrough"
  | "hasManyThrough"
  | "morphTo"
  | "morphMany"
  | "morphToMany";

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
  /**
   * Vector width when `kind` is `"vector"` (`vector(n)`); omitted means an
   * unconstrained `vector` column (ADR-0144).
   */
  dimensions?: number;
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
  /** Intermediate model const name (hasOneThrough / hasManyThrough). */
  throughModel?: string;
  /** Morph name for polymorphic relations (default: the relation name). */
  morphName?: string;
  /** FK on the through model pointing at the parent (through relations). */
  firstKey?: string;
  /** FK on the target pointing at the through model (through relations). */
  secondKey?: string;
}

/** A database-level index definition. */
export interface IndexDefinition {
  columns: string[];
  unique: boolean;
  /** Optional index name (defaults to a generated name). */
  name?: string;
}
