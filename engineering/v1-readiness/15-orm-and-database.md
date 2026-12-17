# 15 — KwivaORM and database architecture

**Spec baseline:** [`docs/framework/10-database.md`](../../docs/framework/10-database.md),
[`ADR-0010`](../../docs/framework/adr/ADR-0010-kysely-pglite-bunsql.md),
[`ADR-0020`](../../docs/framework/adr/ADR-0020-search-postgres-fts.md),
[`ADR-0022`](../../docs/framework/adr/ADR-0022-model-ir-search.md)

## Model architecture

`defineModel(factory, options)` (`data/src/model/define-model.ts:40-102`):

1. builds a field API (`makeFieldsApi`), runs the user factory;
2. partitions fields vs. relations, ensures an implicit PK;
3. injects system fields from `timestamps/softDelete/audit` options;
4. collects hooks, scopes, indexes, casts, accessors, mutators, global scopes,
   fillable/guarded and tenant field into a `BoundModel`;
5. compiles the frozen `ModelDefinition` IR (`compileIR`);
6. creates a model class with statics, attaches scopes, binds name, returns it.

Type inference flows through `SystemFields<F,O>`, `ScopeMapOf<F,O>`, `InputOf`,
`RowOf`, `ModelInput`/`ModelRow`. Relation kinds are additive in the frozen IR
(R2b decisions 12.14/12.17): `belongsTo`, `hasMany`, `manyToMany`, through and
polymorphic variants, casts/accessors/observers/global scopes are runtime-only
so the IR stays frozen.

## Query architecture

`query/builder.ts` is the fluent facade over clause/action modules split in R1.1;
`query/compiler.ts` → `query/grammars/pg.ts` + processors emits SQL through
Kysely. `query/repository.ts` is a **public** CRUD facade preserved deliberately
(plan correction 1.3). Features present: where/order/select/join/pagination,
aggregates, subqueries (`whereHas`/`has`/`withCount`/`withAggregate` as correlated
sub-selects), bulk ops, transactions, returning, raw bindings,
`chunkById`, and fluent `firstOrCreate`/`updateOrCreate`/`refresh`/`replicate`/
`associate`/`dissociate`/`loadMissing`.

Known limitations documented in the decision log: global scopes are not
injected into `whereHas` sub-selects; nested paths under `morphTo` are not
expanded; rejects shapes it cannot compile correctly rather than emitting bad
SQL. That is the right failure mode.

## Database architecture

`dialect/kysely.ts` is the only Kysely adapter: driver selection
(`postgres` → Bun.SQL, otherwise PGLite), error mapping (23505/23503/23502 →
Kwiva errors), config→pool translation, and lifecycle. **But** it also holds
module-level `ambient` and `ambientConfig` set by `configureDatabase()`
(`:83-114`) — a process-global database.

Migrations live in `migrations/` (runner, generate, introspect, render, ddl,
ops in the uncommitted R4 tree). Postgres FTS lives in `@kwivajs/data` by design
(ADR-0020), not in `@kwivajs/search`; the search package is mostly declarations
and config.

## Assessment against v1 needs

| Need                                       | Status                                                                   | Note                                    |
| ------------------------------------------ | ------------------------------------------------------------------------ | --------------------------------------- |
| Expressive typed model definition          | Mature                                                                   | infers row/input types from DSL         |
| Conventional table naming / implicit PK    | Mature                                                                   | const name identity + bindName          |
| Relations (belongsTo/hasMany/manyToMany)   | Mature                                                                   | in-spec set complete                    |
| Through/polymorphic relations              | Implemented (R2b)                                                        | nested morphTo paths deferred by design |
| Casts/accessors/mutators/observers/scopes  | Implemented (R2b)                                                        | runtime-only; IR untouched              |
| Query depth / aggregates                   | Implemented (R2b)                                                        | throws on unsupported shapes            |
| Transactions / returning / bulk            | Present                                                                  | via Kysely adapter                      |
| Migrations + generate/introspect           | Present, changing in R4                                                  | needs re-verification after R4 lands    |
| Connection ownership / multi-app isolation | **Weak**                                                                 | ambient singleton (R-03)                |
| Explicit initialization                    | Principle holds for `configureDatabase`, but global state contradicts it | R-03                                    |
| ORM feature freeze for v1                  | Not yet declared                                                         | R-12                                    |

## Recommendations

### R-03 — explicit database ownership (P0)

**Recommendation:** Replace module-level DB ambient state with an app-owned
handle. `createKernel` or `bootAppFromRoot` creates a `Database` object from
config and stores it on `AppContext`; `defineModel` queries resolve the DB from
the ambient app context (or an explicit argument) exactly as `loadService`
does. Keep `configureDatabase()` as a deprecated shim for one process-wide
database only if needed for compatibility; document that it is not
multi-app-safe.

- **Category:** data architecture / runtime reliability.
- **Current implementation:** `dialect/kysely.ts:83-114`.
- **Evidence:** module-level `ambient`; `closeDatabase()` clears global; no
  per-app handle; `AppContext` has no `db` field despite `context.ts:8` saying
  "data adds `db`, `tenant`".
- **Problem:** two apps in one process (tests, multi-tenant hosts) race on one
  connection; violates "no global mutable application state".
- **Impact:** test isolation requires sequential teardown; cannot boot two apps
  with different databases.
- **Architectural implications:** makes data an injected concern like services;
  keeps `core` acyclic via a structural DB seam.
- **Reference inspiration:** Laravel's container-managed DB + AdonisJS's
  application-owned Lucid manager, expressed with explicit context.
- **Proposed approach:** `AppContext.database?: DatabaseSeam`; models/hooks take
  an optional database source; boot wires it.
- **Performance:** no change; pooling config already exists
  (`poolOptions`, `:68-81`).
- **Type safety:** a typed `DatabaseSeam` replaces `Record<string, unknown>`.
- **DX:** explicit, inspectable ownership; no surprise in tests.
- **Breaking changes:** internal for most apps; `configureDatabase` stays.
- **Complexity:** medium.
- **Priority:** P0. **v1:** yes. **Acceptance:** two apps with different DBs
  boot in one test process; no global `ambient` in runtime source.

### R-12 — freeze v1 ORM scope (P2)

Declare in `docs/framework/10-database.md` that v1 supports the current
feature set and that polymorphic nesting, global scopes in `whereHas`, and new
dialects are post-v1. Freeze the additional public types consumed by 2+
packages with the rule-7 marker.

## Cross-references

- [11-application-architecture.md](11-application-architecture.md)
- [20-breaking-api-recommendations.md](20-breaking-api-recommendations.md)
