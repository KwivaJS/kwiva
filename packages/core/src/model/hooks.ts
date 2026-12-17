// Model IR — lifecycle hooks and local query scopes.
// FROZEN — additive-only cross-package contract (engineering standard rule 7;
// v1 ORM scope freeze in `docs/framework/10-database.md`).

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
 *  on the runtime model in @kwivajs/data). */
export interface HookDefinition {
  name: ModelHook;
}

/** A declared local query scope (name only; the query fn lives in @kwivajs/data). */
export interface ScopeDefinition {
  name: string;
}
