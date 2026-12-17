# 05 — Query builder and SQL compilation

**Status:** Verified from source.

## Public surface (actual)

On every model const (`model/types.ts:227-330`, `concerns/statics.ts:9-65`):
`where`, `orWhere`, `whereIn`, `whereNotIn`, `whereNull`, `whereNotNull`,
`whereBetween`, `whereLike`, `whereRecord`, `search`, `orderBy`, `limit`,
`offset`, `select`, `distinct`, `with`, `withTrashed`, `onlyTrashed`, `tenant`,
`scope`, `withoutGlobalScopes`, `has`, `orHas`, `whereHas`, `orWhereHas`,
`whereDoesntHave`, `orWhereDoesntHave`, `withCount`, `withAggregate`, `all`,
`get`, `first`, `firstOrFail`, `find`, `findOrFail`, `findMany`, `firstOrCreate`,
`firstOrNew`, `updateOrCreate`, `create`, `insert`, `destroy`, `count`, `exists`,
`chunk`, `chunkById`, `lazy`, `cursor`, `max`, `sum`, `avg`, `pluck`, `value`.
Plus DDL statics `index`, `unique`, `hook`, `observe`.

No `query()`, `min()`, `paginate()`, `whereRaw`, `whereColumn`, `lockForUpdate`,
`withSum` (only `withAggregate`), `upsert` on the builder, or `toSql()`.

## Construction model: mutable

`QueryBuilder` holds one `state: QueryState` (`query/builder.ts:59-60`). Every
clause mutates it:

- `where` pushes nodes (`clauses/where.ts:69,86-116`).
- `orderBy`/`limit`/`offset` mutate (`clauses/order.ts:27-39`).
- `first()` calls `this.limit(1)` (`actions/read.ts:93-96`).
- `value()` calls `this.limit(1).pluck(...)` (`actions/aggregates.ts:94-100`).
- `select()` returns a _new_ builder but spreads the state, sharing the
  `wheres`/`orderBys`/`withs` arrays (`clauses/select.ts:28-38`).
- Only `chunk`, `chunkById`, `lazy`, `cursor` clone (`actions/iterate.ts:97-101`).

Consequence: reusing a builder after a terminal can leak `limit`, and mutating a
`select()` derivative can mutate the original's where list.

## SQL compilation

Kwiva does not compile SQL itself. `query/grammars/pg.ts` translates
`QueryState` into Kysely builder calls; Kysely's `PostgresQueryCompiler`
produces SQL and `$n` parameters. Dynamic identifiers funnel through
`AnyQb = any` (the single dynamic boundary, `grammars/pg.ts:20`).

Verified checks:

- Values are bound (`eb(ref, op, value)`, `eb.between`, `eb.val`), never
  interpolated into SQL.
- Identifiers resolve through the binding map for field refs; raw strings pass
  through by design (`columnOf`, `grammars/pg.ts:27-36`).
- `where(field, null)` compiles to `IS NULL` / `IS NOT NULL`
  (`grammars/pg.ts:80-90`).
- `whereIn([])` compiles to `where true/false` (`grammars/pg.ts:91-99`).
- Soft-delete and tenant predicates are injected in `applyScopes`
  (`grammars/pg.ts:206-222`).
- FTS uses bound `websearch_to_tsquery` and `sql.ref` for the vector
  (`grammars/pg.ts:229-265`).

## Safety boundaries

Safe: values, FTS term, tenant id, defaults.
Raw/identifier-level: `join(table, left, right)`, `SubQuery.from/where/orderBy`,
`select("column")`, `where("column", ...)`, `withAggregate(column)`. These are
typed loosely (`string & {}`) and are not distinguishable from safe field refs
in the type system.

## Relation plans

`has`/`whereHas`/`withCount` compile to correlated `IN` sub-selects or
aggregates (`relations/plans.ts`). They apply target soft-delete and tenant
predicates but **not target global scopes** (`plans.ts:51-77`), unlike eager
loading.

## Verdict

The compilation boundary is right: Kwiva owns fluently-expressible ORM
semantics, Kysely owns SQL. The builder state model and the string-ref typing
are the defects. **Refactor the builder to immutable state; keep the grammar.**

Score: **8/10** SQL compilation, **6/10** query builder.
