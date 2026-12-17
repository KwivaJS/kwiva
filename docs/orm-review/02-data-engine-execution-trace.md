# 02 — Data engine execution trace

**Status:** Verified by reading source paths. Boxes marked _dashed_ are work that
happens per call and could be cached.

## 1. Define a model

```mermaid
flowchart LR
  A["defineModel(factory, options)"] --> B["makeFieldsApi()"]
  B --> C["user factory builds Field/RelationBuilder"]
  C --> D["partitionFields"]
  D --> E["ensureImplicitPk + injectSystemFields"]
  E --> F["compileIR → ModelDefinition (plain, mutable)"]
  F --> G["BoundModel {ir, hooks, scopes, casts, ...}"]
  G --> H["createModelClass → statics + prototype"]
  H --> I["bindModel (WeakMap)"]
  I --> J["discovery: bindName(name) → table"]
```

Evidence: `model/define-model.ts:40-102`, `model/fields.ts`, `model/compile-ir.ts`,
`model/concerns/class.ts`, `model/register.ts`.

Work at definition time: field partition, IR compile, static attachment
(~60 closures), scope attachment. The IR is **not frozen** and can be mutated
later by `Model.index/unique/hook/observe`.

## 2. Initialize the database

```mermaid
flowchart TD
  A["boot/config: DatabaseConfig"] --> B["configureDatabase(config)"]
  B --> C["createKysely(config)"]
  C --> D{"driver === 'postgres'?"}
  D -- "yes" --> E["createBunSqlDialect(toBunSqlConfig)"]
  D -- "no" --> F["createPgliteDialect(dataDir, extensions)"]
  E --> G["new Kysely({dialect})"]
  F --> G
  G --> H["ambient = Kysely; ambientConfig = config"]
```

Evidence: `dialect/kysely.ts:42-99`, `dialect/bun-sql.ts:132-140`,
`dialect/pglite.ts:66-83`. A previous ambient instance is overwritten, not
destroyed. `AppContext.database` can override the ambient handle
(`dialect/kysely.ts:111-122`).

## 3–4. Register and resolve a connection

- Registration: `bindName` stamps `name`/`table` on the `BoundModel` and adds
  the model to a module-level `Map` (`model/register.ts:41-62`).
- Resolution: `getDb()` returns the ambient transaction (`AsyncLocalStorage`)
  or `getKysely()` (`runtime/transaction.ts:38-41`). `getKysely()` prefers
  `currentContext()?.database`, then the process ambient (`dialect/kysely.ts:111-122`).
- Per query, Bun SQL reserves a pooled connection and releases it afterwards
  (`dialect/bun-sql.ts:90-97,122-124`). PGlite serializes on one connection.

## 5–7. Build, compile, execute a query

```mermaid
flowchart LR
  A["Post.where(...).orderBy(...)"] --> B["attachStatics dispatch"]
  B --> C["new QueryBuilder(bound)"]
  C --> D["clause methods push into QueryState"]
  D --> E["terminal: get()/first()/count()"]
  E --> F["resolveBinding(bound) → table + column maps"]
  F --> G["scopedState: clone + apply global scopes"]
  G --> H["compileSelect(db, binding, state)"]
  H --> I["Kysely builder: selectFrom/where/orderBy/limit"]
  I --> J[".execute() on getDb()"]
  J --> K["driver: reserve → unsafe(sql, $n) → release"]
```

Evidence: `query/builder.ts`, `query/clauses/*`, `query/globals.ts`,
`query/grammars/pg.ts:268-307`, `query/processors/index.ts:39-51`,
`dialect/bun-sql.ts:42-61`.

Per-query work that is not cached: `resolveBinding` rebuilds `Map`s via
`tableColumns(ir)` (`query/compiler.ts:168-192`); `scopedState` may clone the
state; Kysely recompiles every query (no statement cache).

## 8–10. Retrieve and hydrate

```mermaid
flowchart TD
  A["rows from driver"] --> B["hydrateRow per row: snake→camel + kind normalize"]
  B --> C["applyCounts (withCount aliases)"]
  C --> D["createInstance per row"]
  D --> E["applyReadCasts (mutates row)"]
  E --> F["Object.assign own data props"]
  F --> G["attachAccessors (defineProperty)"]
  G --> H["relation getters (defineProperty per relation)"]
  H --> I["WeakMap internals: bound, exists=true, original=snapshot(...)"]
  I --> J["eager loads via loadWith (sequential, batched)"]
```

Evidence: `query/hydrate.ts:31-42`, `query/actions/read.ts:72-91`,
`model/instance/hydrate.ts:108-140`, `relations/planner.ts:31-58`.

## 11–12. Modify and save a model

```mermaid
flowchart TD
  A["instance.attr = value"] --> B["save()"]
  B --> C["transaction() (always: BEGIN)"]
  C --> D{"internals.exists?"}
  D -- yes --> E["snapshot + diff → dirty"]
  E --> F["prepareWrite: mutators + write casts"]
  F --> G["hooks: beforeSave, beforeUpdate"]
  G --> H["UPDATE ... SET dirty WHERE pk = ?"]
  H --> I["hooks: afterUpdate, afterSave"]
  I --> J["original = snapshot; updatedAt"]
  D -- no --> K["prepareWrite + stampDefaults + timestamps"]
  K --> L["hooks: beforeSave, beforeCreate"]
  L --> M["INSERT ... RETURNING *"]
  M --> N["hydrateRow + read casts + afterCreate/afterSave"]
  N --> O["assign back; exists=true; original=snapshot"]
  C --> P["COMMIT (+ commit callbacks)"]
```

Evidence: `model/instance/persist.ts:23-156`, `runtime/transaction.ts:55-86`.
Every save costs BEGIN + statement + COMMIT.

## 13. Transaction

`transaction(fn)`:

- if an ambient transaction exists: create a savepoint, run `fn` in a new core
  scope, adopt commit/rollback callbacks into the parent on success
  (`runtime/transaction.ts:95-131`);
- else if a core transaction scope exists: just run `fn` in the outer scope;
- else start a Kysely controlled transaction, run `fn`, commit, then flush
  commit callbacks (`runtime/transaction.ts:69-86`).

On Bun SQL the savepoint step throws: the driver has no savepoint methods and
Kysely's `RuntimeDriver` raises "The `savepoint` method is not supported by
this driver" (`node_modules/kysely/dist/driver/runtime-driver.js:78-95`).

## 14–15. Relations and eager loading

- Lazy: `post.author` getter → handle `.load()` → `loadRelation` → batched loader
  for one parent → define own value prop.
- Eager: `state.withs` → `loadWith` groups specs by head relation → one query per
  relation per depth → `attachLoaded` defines own value props → recurse into
  children grouped by target.
- Pivot relations read the pivot table with raw Kysely, then batch the target
  `whereIn` (`relations/many-to-many.ts:38-60`).

## 16. Migration

`migrate(migrations, db?)` → ensure ledger → read applied set → probe engine
capabilities → sort pending → per migration: Kysely transaction, `up(api)`
queues ops, `drain()` executes them, insert ledger row, commit, then run
post-commit ops (CONCURRENTLY/VACUUM). No advisory lock is taken
(`migrations/runner.ts:101-149`).

## 17. Raw SQL

There is no public raw-SQL API from `@kwivajs/data`'s barrel. Internal paths use
the `sql` tag re-exported by `dialect/kysely.ts` (migrations, introspection).
The builder exposes raw _identifiers_ (`join(table, ...)`, `SubQuery.from`,
`select("column")`) but not raw expressions.

## 18. Database exception

Any statement error → `executeMapped` catches → `mapDbError`: 23505/23503 →
`ConflictError`; 23502 → `ValidationError`; an existing `KwivaError` passes;
everything else becomes `KwivaError("INTERNAL", "Database error")` with cause
(`dialect/kysely.ts:21-39`, `query/processors/index.ts:14-21`). `transaction()`
normalizes errors the same way (`runtime/transaction.ts:134-142`).

## Repeated work worth caching (interpretation)

| Work                     | Frequency                 | Where                               |
| ------------------------ | ------------------------- | ----------------------------------- |
| `tableColumns(ir)` Maps  | every query/relation load | `query/compiler.ts:174`             |
| `dataKeys(bound)`        | every snapshot/dirty/pick | `model/instance/internals.ts:24-26` |
| Relation getters         | every hydrated instance   | `model/instance/hydrate.ts:121-132` |
| `resolveModel`/`boundOf` | every relation load       | `relations/shared.ts:39-58`         |
| Kysely SQL compilation   | every execution           | `query/processors/index.ts:46`      |
