# 19 — Greenfield architecture

**Status:** Independent design after the source audit. Recommendations, not
implementation.

Assume Kwiva ORM starts today, keeping the project's identity: Eloquent-shaped
models, TypeScript-native types, Bun runtime, Postgres-only, Kysely as the SQL
compiler, PGlite for dev/test and Bun SQL for production.

## 19.1 ORM architecture

**Paradigm:** Active Record with a thin repository facade. No identity map or
unit of work in v1; add them only if a concrete feature demands them.

**`defineModel`:**

```ts
const Post = defineModel(
  (f) => ({
    id: f.id(),
    title: f.string().unique(),
    author: f.belongsTo("User").optional(),
    comments: f.hasMany("Comment"),
  }),
  {
    timestamps: true,
    softDelete: true,
    casts: { meta: "json" },
    fillable: ["title", "authorId", "meta"],
  }
);
```

- `factory` returns fields/relations.
- `options` is runtime metadata: timestamps, softDelete, tenant, casts,
  accessors, mutators, scopes, global scopes, hooks, fillable/guarded, hidden,
  appends, computed, routes, permission, search.
- A third `metadata` argument does not exist today and is not needed: schema
  metadata belongs to the compiled IR, runtime metadata to the bound model.

**Model types:** infer `RowOf`, `InputOf` (keep requiredness in `create`),
`RelationNames`, `ScopeMap` from the factory brands. Keep the phantom `__brand`
approach; it costs nothing at runtime.

**Definition-time compilation:**

1. Partition fields/relations.
2. Inject system fields, ensure PK.
3. Compile the IR once; deep-freeze it.
4. Build and cache lookup tables: field→column, column→field, kind by column,
   data keys, relation descriptors, table name, pivot names.
5. Create the runtime object (hooks, scopes, casts, ...) and register it in an
   app-owned registry.

**Instances:** plain objects from a shared prototype (fast, no class identity
lie) or real class instances. If plain objects remain, document that
`instanceof` is false, or return actual class instances. Recommended: real
class instances with a private data map is slower; plain objects with a
prototype is faster. Choose plain objects and remove the fake class constructor
from the public type, exposing `Model.make(data)`.

**Dirty tracking:** snapshot primitive/date/bigint values; deep-clone or
structural-hash JSON values at snapshot time so nested mutation is detectable.
Alternative: wrap JSON attributes in read-only proxies. Recommended: deep
snapshot for `json` fields only, shallow elsewhere.

**Persistence:** INSERT when no PK/exists, UPDATE dirty fields otherwise, inside
the caller's transaction (do not force a transaction for a single statement
unless hooks require it; provide `save({ atomic: true })`). Verify affected
rows; provide optimistic locking via a version/timestamp column option.

**Lifecycle events:** keep hooks (`before*/after*`), allow a `before*` hook to
cancel by returning `false`, and optionally emit via the app event bus outside
the ORM.

## 19.2 Query architecture

- Kysely remains the only SQL compiler.
- The Kwiva builder is a thin ORM layer: state → Kysely expressions.
- **Immutable builder:** every method returns a new builder with a frozen
  state; terminals never mutate.
- Expose `Model.query()` as an explicit root (optional alias of the model
  const) and `Model.toSql()` for debugging.
- Raw SQL: expose `db.raw` (`sql` tag) and `Model.whereRaw`, clearly named
  unsafe, returning `Expression` values that are accepted where expressions
  are accepted.
- Scopes: local (method) and global (per model), plus named reusable scope
  objects; relation constraints reuse the same builder.
- Reusable query definitions: a `QueryScope` value that can be applied to any
  builder of the model.

## 19.3 Relationship architecture

- Declared in the model factory; metadata compiled into relation descriptors
  (name, kind, target, FK/local key overrides, through model, morph name,
  pivot table/columns, pivot extras).
- Resolve target models lazily at load time through the app registry.
- Typed eager loading: `with("comments.author")` should narrow the returned
  row type to include loaded relations (or an explicit `Loaded<>` helper).
- Batched loading: one query per relation per depth, parallel across
  independent relations, chunked parent sets (e.g. 1000 IDs).
- Pivot data attached to related instances under a documented `pivot` key when
  `withPivot` is declared.
- Relationship persistence: `attach`/`detach`/`sync`/`toggle` in the caller's
  transaction, with pivot FK constraints required by migrations.
- Handles as methods (`post.comments()`) or lazy getters; eager-loaded values
  shadow them.

## 19.4 Data engine architecture

| Layer               | Owns                                                   | Must not own           |
| ------------------- | ------------------------------------------------------ | ---------------------- |
| ORM model           | definition, instances, hooks, scopes, serialization    | SQL text               |
| Model registry      | name→runtime map, per app                              | global process state   |
| Metadata engine     | compiled IR + cached lookups                           | mutation after compile |
| Query engine        | fluent state, immutability, relation plans             | SQL compilation        |
| SQL compiler        | Kysely grammar translation only                        | driver details         |
| Dialects            | PGlite / Bun SQL dialects                              | ORM semantics          |
| Driver              | connections, transactions, savepoints, cancellation    | SQL generation         |
| Adapter             | dialect capabilities, migration lock                   | business rules         |
| Connection manager  | app-owned lifecycle, pooling config                    | ORM state              |
| Transaction manager | ALS scope + Kysely controlled transactions + callbacks | driver commands        |
| Schema builder      | Kysely schema + Postgres ops                           | drift policy           |
| Migration engine    | ledger, ordering, locking, phases                      | model semantics        |
| Result hydration    | snake→camel, kind normalization, casts                 | persistence            |
| Type conversion     | driver value normalization                             | query building         |

One owner per concern; no duplicate SQL compilation.

## 19.5 Database integration

- **Bun SQL:** one vendored dialect implementing the complete Kysely `Driver`
  contract (savepoints, commit tag, cancellation, discard, pool options,
  streaming or explicit "no streaming"). Test against real Postgres in CI.
- **PGlite:** Kysely's first-party dialect, app-owned instance, no global
  ambient handle. Single connection is a feature, not a bug.
- **Future databases:** add a dialect package; keep the ORM Postgres-shaped
  until a second family is actually required. Database-specific capabilities
  live behind `capability` gates, not in the common model API.

## 19.6 Runtime architecture

- Definition time: compile IR, freeze, build caches.
- Startup: create the app-owned database, probe capabilities lazily, register
  models.
- Query time: immutable state → Kysely nodes → compile → execute.
- Metadata caching: per bound model (columns, kinds, data keys, relations).
- Query caching: none in v1; Kysely compilation is cheap relative to I/O.
- Prepared statements: optional later; Bun `unsafe` today.
- Connection lifecycle: app-owned, explicit close, no ambient singleton.
- Hydration: minimal per-row work, no per-instance relation `defineProperty`.
- Async boundaries: one await per query; eager loads parallel where possible.

## 19.7 Type architecture

- Model: factory-brand inference (keep).
- Insert: `InputOf` with requiredness enforced in `create`.
- Update: `Partial<RowOf>` minus PK/system.
- Relations: names inferred; loaded relations reflected in return types.
- Query results: `select` narrows; joins can extend the row type if typed
  tables are passed.
- Transactions: `transaction(fn)` with an optional typed `trx` argument.
- Database-specific types: keep Postgres kinds; extend the kind union
  additively (decimal, array, bytea) with casts.
- Declaration files: avoid deep conditional recursion; keep generics flat
  (brand objects, mapped types over the field record).
- Type-checking performance: measure with `tsc --extendedDiagnostics`; avoid
  recursive relation-inference types.

## Trade-offs

| Decision                       | Benefit                              | Cost                                                  |
| ------------------------------ | ------------------------------------ | ----------------------------------------------------- |
| Active Record, no unit of work | Simple, fast, predictable            | No automatic change-set across aggregates             |
| Kysely compiler                | Correct, typed SQL                   | Some advanced SQL needs raw escape                    |
| Plain-object instances         | Fast hydration, little allocation    | No `instanceof`; document or use factory              |
| Immutable builders             | Reuse safety, concurrency safety     | More allocation per chain (cheap, structural sharing) |
| Deep JSON snapshots            | Correct dirty tracking               | Cost proportional to JSON size                        |
| Postgres-only                  | One grammar, one migration path      | No SQLite/MySQL                                       |
| App-owned DB handle            | Multi-app safety, explicit lifecycle | Boot code must wire it                                |

## Package boundaries (recommended)

```mermaid
graph TD
  core["@kwivajs/core: IR types, errors, ALS transaction scope"]
  data["@kwivajs/data: model, query, relations, hydration"]
  dialect["@kwivajs/data-dialect-postgres: Bun SQL driver + PGlite dialect (internal today)"]
  migrate["@kwivajs/data-migrations (optional split)"]
  http["@kwivajs/http"]
  data --> core
  dialect --> core
  data --> dialect
  migrate --> dialect
  http --> data
```

For v1 the packages can stay inside `@kwivajs/data`; the important boundary is
module-level (dialect sealed), which already exists.
