// Model IR — normalized model-level options.
// FROZEN — additive-only cross-package contract (engineering standard rule 7;
// v1 ORM scope freeze in `docs/framework/10-database.md`).

/**
 * tsvector `setweight()` class for a search field (ADR-0020, ADR-0022).
 * Frozen additive-only: part of the core model IR contract.
 */
export type SearchWeight = "A" | "B" | "C" | "D";

/** Shared validation for Postgres regconfig identifiers (ADR-0020 D2). */
export const SEARCH_LANGUAGE_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * One field declared for Postgres full-text search (ADR-0022 D1).
 * Frozen additive-only: part of the core model IR contract.
 */
export interface ModelSearchField {
  /** camelCase field name from the model definition. */
  field: string;
  /** tsvector setweight class; default "A". */
  weight?: SearchWeight;
}

/**
 * Declarative search index on a model (ADR-0020 D2, ADR-0022 D1).
 * Frozen additive-only: part of the core model IR contract.
 */
export interface ModelSearchOptions {
  /** Fields to index. */
  fields: ModelSearchField[];
  /** Postgres regconfig literal; default "english". */
  language?: string;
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
  /** Computed/derived field names (runtime accessors live in @kwivajs/data). */
  computed?: string[];
  /** Composite UNIQUE constraints (each inner array is a set of columns). */
  uniques?: string[][];
  /** When `false`, no REST routes are generated for this model. */
  routes: boolean;
  /** Primary-key field name (default `"id"`). */
  primaryKey?: string;
  /** Version field for optimistic locking on updates/deletes (additive). */
  optimisticLock?: string;
  /** Declarative Postgres full-text index (ADR-0020/ADR-0022, additive). */
  search?: ModelSearchOptions;
  /**
   * Per-model REST query allowlists (ADR-0072, additive). Absent means every
   * declared queryable field/relation is accepted; an empty list allows none.
   * Vector, hidden, non-visible and policy-denied fields are never queryable
   * regardless of these lists.
   */
  rest?: {
    /** Field paths accepted in `filter.*` (`relation.field` for relation filters). */
    allowedFilters?: string[];
    /** Field names accepted in `sort`. */
    allowedSorts?: string[];
    /** Relation names accepted in `include`. */
    allowedIncludes?: string[];
    /** Field names accepted in `fields`/`select`. */
    allowedFields?: string[];
    /** Hard cap for `perPage` (default 100). */
    maxPerPage?: number;
  };
}
