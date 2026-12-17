# 22 — Target architecture

**Status:** Recommendation. Nothing here is implemented.

## Principles

1. One owner per concern.
2. Kysely compiles SQL; Kwiva expresses ORM semantics.
3. The model definition is immutable after compilation.
4. Runtime state is app-owned, never a process global.
5. Drivers implement their engine's full lifecycle contract.
6. PGlite and Bun SQL are independent paths under one grammar.
7. Types describe actual runtime behavior.

## Package responsibilities (v1, inside `@kwivajs/data`)

```mermaid
graph TD
  subgraph core["@kwivajs/core"]
    ir["IR types + FieldKind"]
    err["Errors"]
    als["Transaction ALS scope"]
  end
  subgraph data["@kwivajs/data"]
    model["model/ defineModel, fields, IR compile, registry"]
    inst["instance/ hydrate, persist, dirty, serialize"]
    query["query/ builder, state, grammar, hydrate"]
    rel["relations/ loader, planner, plans, pivot"]
    mig["migrations/ runner, ops, ddl, generate"]
    rest["rest/ routes, parse, schemas"]
    rt["runtime/ transaction, db"]
    dia["dialect/ kysely, pglite, bun-sql, config"]
  end
  ir --> model
  model --> inst
  model --> query
  query --> rel
  query --> dia
  inst --> dia
  rt --> dia
  mig --> dia
  rest --> query
  als --> rt
```

## Dependency graph rules

- `core` has zero `@kwivajs/*` dependencies.
- `model` depends on core types only.
- `query`/`instance`/`relations` depend on model + dialect types.
- `dialect` is the only engine importer.
- `migrations` depends on dialect + model IR.
- `rest` depends on query.
- No cycles; the existing graph gate enforces it.

## Model definition lifecycle

```mermaid
sequenceDiagram
  participant App
  participant defineModel
  participant Compiler
  participant Registry
  App->>defineModel: defineModel(factory, options)
  defineModel->>Compiler: partition + system fields + PK
  Compiler->>Compiler: compile IR (deep freeze)
  Compiler->>Compiler: build lookup caches
  defineModel->>Registry: register(boundRuntime)
  Registry-->>App: Model const
  Note over Registry: app-owned registry, not a module global
```

## Metadata lifecycle

1. Compile once at definition.
2. Freeze the IR recursively.
3. Cache per model: `table`, `columnsByField`, `fieldsByColumn`, `kinds`,
   `dataKeys`, relation descriptors, pivot names.
4. Runtime metadata (hooks, scopes, casts) lives in a separate mutable object
   owned by the runtime, never in the IR.
5. Discovery binds the const name exactly once; rebinding throws.

## Query execution pipeline

```mermaid
flowchart LR
  A["Model.where(...)"] --> B["immutable QueryState"]
  B --> C["terminal"]
  C --> D["binding (cached)"]
  D --> E["global scopes (pure)"]
  E --> F["Kysely nodes via grammar"]
  F --> G["compile"]
  G --> H["transaction or ambient connection"]
  H --> I["driver execute"]
  I --> J["hydrate rows"]
  J --> K["instance creation"]
  K --> L["eager load (parallel, chunked)"]
```

## SQL compilation boundary

- Kwiva grammar: state → Kysely expressions.
- Kysely: expressions → SQL + `$n` parameters.
- No string SQL in ORM code; migrations may use the `sql` tag for DDL.
- Raw identifiers accepted only through explicitly named raw APIs.

## Connection architecture

```mermaid
graph TD
  App["App boot"] --> DB["createDatabase(config) → Database handle"]
  DB --> K["Kysely instance(s)"]
  K --> D1["Bun SQL dialect → Bun SQL pool"]
  K --> D2["PGlite dialect → PGlite instance"]
  DB --> Close["close(): destroy Kysely → close driver"]
  Ctx["AppContext.database"] --> DB
```

- No module-level ambient database.
- A `Database` object owns Kysely, config, and close.
- Tests create one per test file and close in teardown.
- `getPglite()` is removed or moved to the Database handle.

## Bun SQL integration

- Complete Kysely `Driver`: savepoint/rollback/release via compiled SQL, commit
  tag check, connection discard on failed rollback, cancellation if supported.
- Forward all pool options with URL configs.
- Stream via Bun's cursor API if it exists; otherwise document no streaming and
  have `cursor()` page explicitly.
- Real-Postgres CI lane.

## PGlite integration

- First-party `PGliteDialect`, app-owned instance.
- Single-connection semantics documented; no pool.
- Same grammar and migrations.
- Contrib extensions registered from config.

## Transaction architecture

- `transaction(fn)` keeps the ALS scope and Kysely controlled transactions.
- Savepoints implemented by the driver (both drivers).
- Commit only reports success when the database committed.
- Commit callbacks flush after a real commit; rollback callbacks after a real
  rollback.
- Optional isolation level/access mode parameters.
- Detached async work is the caller's responsibility; docs warn.

## Relationship execution

- One batched query per relation per depth, parallel across independent
  relations, chunked parent IDs.
- Constraints share the same builder and state rules.
- Pivot payloads attached when declared.
- FK/local-key overrides honored from the IR.
- Eager-loaded relation types reflected in the result.

## Hydration and persistence

- One hydration funnel.
- No per-instance relation `defineProperty`; prototype getters resolve through
  internals, eager values are own props.
- Snapshots: deep for JSON, shallow for scalars.
- Persist: dirty-only update, row-count verification, optional optimistic lock.
- Hooks can cancel.

## Schema and migration architecture

- Kysely schema builder + explicit Postgres ops.
- Advisory lock around `migrate`/`migrateDown`.
- Checksums in the ledger.
- Drift: columns (type/null/default), indexes, CHECKs, FKs, search vector;
  report extras, never drop silently.
- Expand-and-contract helpers for destructive changes.
- Post-commit phase preserved and documented.

## Type-system boundaries

- Brand-based inference for fields.
- `create` requires required fields.
- Relation names inferred; loaded relations typed.
- `select` narrows rows.
- Transaction callback receives a typed handle.
- Avoid recursive conditional types; measure type-check time.

## Error handling

- Map common PG codes (unique, FK, not-null, check, deadlock, serialization,
  timeout, connection) to `KwivaError` subclasses.
- Preserve `cause`.
- Retry only where explicitly requested (serialization/deadlock) with bounded
  attempts.
- Never expose parameters or credentials in messages.

## Resource lifecycle

```mermaid
stateDiagram-v2
  [*] --> Created: createDatabase(config)
  Created --> Open: first query (driver init)
  Open --> InTransaction: transaction()
  InTransaction --> Open: commit/rollback
  Open --> Closed: close()
  InTransaction --> Closed: close() after completion
  Closed --> [*]
```

## Public API examples

```ts
// boot
const database = createDatabase({
  driver: "postgres",
  url: process.env.DATABASE_URL,
});

// query
const posts = await Post.where((f) => f.published, true)
  .with("author")
  .orderBy((f) => f.createdAt, "desc")
  .paginate(1, 20);

// transaction
await database.transaction(async (trx) => {
  const post = await Post.create({ title: "Hello" });
  await Comment.create({ postId: post.id, body: "Hi" });
});

// raw, explicit
const rows = await database.raw<{ n: number }>`select count(*) as n from posts`;
```
