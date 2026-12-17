# 06 — Relations and eager loading

**Status:** Verified from source.

## Implemented relation kinds

`belongsTo`, `hasOne`, `hasMany`, `manyToMany`, `hasOneThrough`,
`hasManyThrough`, `morphTo`, `morphMany`, `morphToMany`
(`packages/core/src/model/fields.ts:27-36`, `packages/data/src/model/fields.ts:132-153`).

## Definition

Declared in the model factory as `f.belongsTo("user").optional()`. The relation
name, target const name, optional flag, through model and morph name are
compiled into the IR (`model/compile-ir.ts:77-95`). FK/pivot/local-key resolution
is deferred to load time.

The IR type supports `foreignKey`, `localKey`, `onDelete`, `firstKey`,
`secondKey` (`packages/core/src/model/fields.ts:62-85`), but **the field DSL
never sets them and the loaders ignore them** (loaders derive keys by
convention). This is a verified gap between IR capability and public API.

## Loading

- `loadRelationData(bound, relName, parents, tenantId, filter)` dispatches to a
  batched loader (`relations/loader.ts:29-121`).
- belongsTo: collect `${rel}Id` from parents, one `whereIn` on target PK
  (`belongs-to.ts`).
- hasMany/hasOne: collect parent PKs, one `whereIn` on the target FK; the FK
  column is discovered by scanning the target's belongsTo relations for a
  back-reference, else `{parent_singular}_id` (`has-many.ts`, `shared.ts:129-157`).
- manyToMany: one pivot read + one target `whereIn` (`many-to-many.ts`).
- through: one through read + one target read (`through.ts`).
- morphTo: group parents by type column, one target query per type
  (`polymorphic.ts:30-63`).
- morphMany/morphToMany: type + id predicates on target/pivot
  (`polymorphic.ts:66-160`).

## Eager loading

`loadWith` groups specs by head relation and loads breadth-first, one query per
relation per depth (`relations/planner.ts:31-58`). Nested paths recurse into the
attached children. This prevents N+1 by construction; the `setQueryListener`
hook exists for tests to assert query counts (`query/processors/index.ts:27-32`).

Observed costs and limits:

- Relations load **sequentially** (awaited in a loop); independent relations
  could be parallel.
- Every relation makes a shallow copy of every instance
  (`instances.map(i => ({...i}))`) and spreading invokes enumerable accessor
  getters (`planner.ts:40`).
- No chunking of parent sets: the `IN` list grows with the parent count (Postgres
  parameter limits apply at ~65k).
- Constrained eager loading supports only `where`, `withTrashed`, `tenant`;
  `orderBy`, `limit`, `select`, joins, search are rejected
  (`relations/constraints.ts:31-48`).
- No relation ordering; hasMany results are in unspecified DB order.
- Pivot data is not attached to loaded models (`withPivot` is type-only), and
  pivot reads bypass tenant/constraint filtering (`many-to-many.ts:38-42`).
- FK overrides and local keys are not supported at runtime.
- Nested paths under `morphTo` are rejected by `pathTarget`
  (`relations/shared.ts:104-122`).

## Query-side relations

`has`, `orHas`, `whereHas`, `orWhereHas`, `whereDoesntHave`,
`orWhereDoesntHave`, `withCount`, `withAggregate` build correlated sub-selects
(`relations/plans.ts`). They apply soft-delete and tenant predicates but not the
target's global scopes; `withCount` re-keys the alias to camelCase in
`applyCounts` (`actions/read.ts:21-38`).

## Verdict

Broad and correct for the common path; the gaps are pivot fidelity, key
overrides, ordering, parallelism and scope consistency. **Optimize**, keep the
batched design.

Score: **6/10** relations, **6/10** eager loading.
