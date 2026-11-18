// Model IR — lifecycle hooks and local query scopes.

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
