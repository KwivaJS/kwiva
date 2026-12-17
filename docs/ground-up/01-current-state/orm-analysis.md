# ORM analysis (current state)

> `@kwivajs/data`: the model DSL, query engine, relations, migrations, runtime,
> search, REST, factories. Evidence from the working tree.

## 1. Shape of the package (Verified)

~11,280 non-test lines across 139 files, organized into dialect, factories,
migrations, model, query, relations, rest, runtime, search, seeders, tests.
Engines: Kysely 0.29 (SQL compilation), PGlite 0.6 (embedded Postgres),
Bun.SQL (production driver). The seal is largely respected: Kysely is imported
directly only by `dialect/*` (plus type-only imports), PGlite only by
`dialect/pglite.ts`, Bun only by `dialect/bun-sql.ts`.

## 2. Model system

- `defineModel(factory, options?)` runs a field DSL, partitions scalars vs
  relations, ensures a primary key, injects system fields, compiles hooks,
  indexes, scopes and options into the frozen core IR (`model/define-model.ts:40-102`).
- Field builders carry phantom brands for inference; relation builders carry a
  kind (`model/fields.ts:40-138`).
- IR is `@kwivajs/core`'s additive contract (`core/src/model/definition.ts:19-27`).
- Type inference: `RowOf` adds belongsTo/morphTo FK aliases; `InputOf` makes
  optional/defaulted fields optional; `Model` is an intersection of row/input
  statics/scopes/constructor (`model/types.ts:38-225`).
- Instances are `Object.create(prototype)` with data as own properties and
  internals in a WeakMap (`model/instance/hydrate.ts:100-130`).

Strengths: genuinely end-to-end inference from a compact DSL; IR separate from
runtime; snake_case mapping centralized in `query/naming.ts`.

Weaknesses: `ModelCore` manually restates much of `QueryBuilder`
(`model/types.ts:227-330`) → drift risk; `Model` is invariant in field generics,
forcing `object` in the registry (`model/register.ts:8-11`); pervasive `any` at
method tables; audit columns are injected but never stamped
(`concerns/system-fields.ts:39-52`); `beforeFind`/`afterFind` are never fired.

## 3. Query engine

- `QueryBuilder` holds a `QueryState`; the fluent surface is merged from
  `clauses/` and `actions/` via declaration merging + `Object.assign`
  (`query/builder.ts:100-126`).
- `resolveBinding` builds field↔column maps, kinds, soft-delete/tenant columns,
  and the PK resolver (`query/compiler.ts:155-179`).
- One grammar (`query/grammars/pg.ts`) compiles state to Kysely expressions:
  wheres, groups, subqueries, aggregates, scopes, FTS, select/write
  (`pg.ts:73-324`).
- Values are parameterized through Kysely's expression builder; migrations emit
  raw SQL with quoted identifiers (`migrations/ops/sql.ts:15-32`).
- Processors execute, map driver errors (PG `23505/23503/23502`) and hydrate rows
  (`query/processors/index.ts`, `query/hydrate.ts`, `dialect/kysely.ts:21-39`).

Strengths: explicit compilation, not a second SQL engine; typed rows; clean
separation state → grammar → processor.

Weaknesses: Postgres-only despite the driver abstraction; no
groupBy/having/union/whereExists/locking/raw clauses; `chunk`/`lazy` use OFFSET
(O(n²)); global scopes re-executed per query; raw-looking strings are treated as
column references, so REST filters with camelCase names produce wrong columns.

## 4. Relations

Nine kinds in IR. Eager loading is batched per relation per depth
(`relations/planner.ts:20-56`, `loader.ts:25-103`). No per-relation constraint
callback. Filters are unsupported for manyToMany/morphToMany in query plans;
`morphTo` cannot be filtered in SQL (`relations/plans.ts:151-161,248-258`).
Nested eager loads under `morphTo` are silently skipped
(`relations/planner.ts:52-53`). manyToMany/morphToMany plans omit soft-delete and
tenant filters, unlike direct relations (`plans.ts:124-148`). No pivot write API
(attach/detach/sync).

## 5. Migrations

- DSL queues operations; runner applies pending migrations in batches and
  transactions; post-commit ops run outside the transaction
  (`migrations/runner.ts:100-149`).
- Capability probing gates Postgres features and extensions
  (`migrations/capability.ts:55-114`).
- IR drift generation is additive-only: no drops, no type changes, no pivot
  tables, always named `auto_generated` (`migrations/generate.ts:84-144`,
  `render.ts:49`) → a second generated migration is treated as already applied.
- `migrateDown` can partially roll back a batch (`runner.ts:202-217`).

Strengths: real migration ledger, transaction handling, capability gating,
searchable column generation.

Weaknesses: generation is not a true diff; enums are check-constrained rather
than native by default; rollback safety gaps.

## 6. Runtime and transactions

Bun.SQL dialect for production, PGlite for dev/test. Ambient module state plus
app-context database handle. Nested transactions become savepoints; core
commit/rollback callbacks are integrated (`runtime/transaction.ts:30-142`).
Every model `save()` opens a transaction, even single statements
(`model/instance/persist.ts:26-32`). Pool `connectionTimeout` is declared but not
forwarded (`dialect/config.ts:10`, `kysely.ts:73-86`).

## 7. Search

Postgres FTS with generated `search_vector` + GIN index; query-side
`websearch_to_tsquery`, optional rank/headline (`grammars/pg.ts:229-265`);
federated `searchAcross` queries models sequentially and merges in memory
(`search/search-across.ts:93-139`).

## 8. REST

Five route specs per model with auth, tenant, permission checks and body
sanitization (`rest/routes.ts:198-352`). Known defects: `meta.total` unscoped
(`routes.ts:215`), comparison operators parsed but applied as equality
(`parse-rest-query.ts:270-281`), multi-value OR not grouped, relation filters
validated against the parent's fields, camelCase filters emitted as raw columns,
`select([...])` passed as one raw ref. Structural schemas have identity
`validate` (`rest/rest-schema.ts:15-62`): they are not validation.

## 9. Factories and seeders

Factories produce deterministic-ish data from shared sequence counters; `uuid`
is random (`factories/define-factory.ts:36-120`). Seeders run sequentially and
rely on `db.upsert` for idempotence, not enforced (`seeders/define-seeder.ts:18-41`).

## 10. Assessment

This is a real ORM with real strengths (typed model DSL, explicit query
compilation, batched relation loading, migration ledger, FTS). Its problems are
not "wrong foundation" but accumulated scope without a complete contract:

- Relations are 80% implemented with silent gaps.
- Migration generation is additive-only and unsafe on re-run.
- REST generation has security-relevant parser bugs.
- Process-global state undermines multi-app isolation.
- The model type surface is manually restated and drifting.

Directions (details in `08-current-vs-greenfield/`): keep the DSL, IR, Kysely
compilation and migration ledger; complete or remove half-built relation
features; fix REST correctness; replace the generation strategy with a real
diff; and decide whether the ORM is Eloquent-shaped (active record) or
query-builder-first.
