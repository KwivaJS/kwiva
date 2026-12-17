# M2 — Data

**Goal:** `@kwivajs/data` package: `defineModel` (with built-in CRUD + auto-exposed REST endpoints), field builder, migrations, seeders.

**Depends on:** M1.
**Enables:** M3 (HTTP uses data for route context), M5 (auth uses data for users).

---

## Skills to load

| Skill                            | When                                         |
| -------------------------------- | -------------------------------------------- |
| `clean-architecture`             | All batches — engine seal enforcement        |
| `database-migration`             | Batch 2.3 — Kysely schema/migration patterns |
| `typescript-advanced-types`      | Batch 2.1 — field builder generics           |
| `test-driven-development`        | Batch 2.2 — repository tests                 |
| `error-handling-patterns`        | Batch 2.2 — data layer errors                |
| `verification-before-completion` | M2 gate — final verification                 |

---

## Batch 2.1 — defineModel + field builder

**Skills:** `typescript-advanced-types`

**Description:** Implement the `defineModel` factory and field builder that
produces the model IR consumed by `@kwivajs/core`. Convention-based naming: the
const name **is** the model identity — no string name argument. Uses the entity
name (no suffix). Built-in CRUD repository is exposed on the const, AND REST
endpoints are auto-exposed at `/api/{pluralized-model-name}`.

### Checklist

- [ ] Create `packages/data/src/model/define-model.ts`
- [ ] `defineModel(factory, options?)` where factory receives field builder `f`
  - No string name argument — const reference is the identity
  - Optional second arg: `{ timestamps?, softDelete?, audit?, tenantField?, permission?, fillable?, guarded?, hidden?, visible?, appends?, computed?, uniques?, routes?, primaryKey?, scopes?, hooks? }` (frozen ModelOptions, core)
- [ ] Field builder methods (`packages/data/src/model/field-builder.ts`): `f.id()`, `f.uuid()`, `f.string()`, `f.text()`, `f.integer()`, `f.bigint()`, `f.float()`, `f.boolean()`, `f.date()`, `f.dateTime()`, `f.time()`, `f.enum(...)`, `f.json()`, `f.belongsTo(model)`, `f.hasOne(model)`, `f.hasMany(model)`, `f.manyToMany(model)`
- [ ] Each returns a chainable descriptor with `.optional()`, `.default(v)`, `.unique()`
- [ ] Returns a `ModelDefinition` conforming to core's IR (no `name` field); relation targets resolve via the model registry (`model/register.ts`)
- [ ] Add `.index(fields)` and `.unique(fields)` on the model definition
- [ ] Add `.hook(event, handler)` for lifecycle hooks
- [ ] Model exposes fluent typed query builder directly on const (no `.repository`): `where`, `orderBy`, `limit`, `get`, `first`, `find`, `findOrFail`, `create`, `update`, `delete`, `count`, etc.
- [ ] Auto-expose REST endpoints: `GET /api/posts`, `GET /api/posts/:id`, `POST /api/posts`, `PATCH /api/posts/:id`, `DELETE /api/posts/:id` — emitted as framework-agnostic route specs (`packages/data/src/rest.ts`); `@kwivajs/http` mounts them at M3

### Documentation

- `docs/framework/10-database.md#models` — defineModel signature
- `docs/framework/10-database.md#field-helpers` — field builder table
- `docs/framework/10-database.md#relations` — relation types

### Commit

```
feat(data): implement defineModel with field builder and built-in CRUD
```

---

## Batch 2.2 — Kysely adapter + compiler + repository implementation

**Skills:** `clean-architecture`, `test-driven-development`

**Description:** Create the Kysely adapter and driver dialects sealed behind
the package boundary (ADR-0010), the fluent → Kysely compiler with
camelCase→snake_case translation, hydration, and the built-in repository that
`defineModel` exposes. Plan of record: `docs/plans/kysely-pglite-bunsql.md`.

### Checklist

- [ ] Create `packages/data/src/dialect/kysely.ts` — the only file importing
      Kysely primitives; lazy dialect selection, ambient instance, shutdown hook
- [ ] Create `packages/data/src/dialect/db.ts` — the `db` helper: `getDb()`
      returns the Kysely instance; `db.transaction()` → Kysely transaction
      (savepoints when nested)
- [ ] Create `packages/data/src/dialect/pglite.ts` — the only file importing
      `@electric-sql/pglite` (wraps Kysely's `PGliteDialect`; `dataDir` for dev,
      in-memory for tests)
- [ ] Create `packages/data/src/dialect/bun-sql.ts` — the only file importing
      `{ SQL } from 'bun'`: the **vendored** Bun.SQL dialect (`Driver` over
      `reserve()/release()` + `unsafe()`, PG adapter/compiler/introspector,
      savepoints for nested transactions, error mapping to Kwiva error codes)
- [ ] Create `packages/data/src/query/naming.ts` — singular→plural table names,
      camelCase→snake_case columns, FK/pivot/index naming (one source of truth)
- [ ] Create `packages/data/src/query/compiler.ts` — fluent builder → Kysely
      query (field refs translated before reaching Kysely; tenant-scope injection).
      `query/*.ts` may import Kysely **types only** (engine-seal gate allows them
      there; runtime Kysely stays in `dialect/`)
- [ ] Create `packages/data/src/query/hydrate.ts` — row → camelCase model
      instance, JS-type normalization (`bigint`, `jsonb`, date strings) for both
      dialects
- [ ] Create `packages/data/src/relations/planner.ts` + `relations/loader.ts` —
      join planner: to-one joins, batched to-many `whereIn` follow-ups, pivot
      joins for `manyToMany`, breadth-first `.with()` loader, instance `.load()`
      (N+1 asserted away by test)
- [ ] Create `packages/data/src/query/repository.ts`:
  ```ts
  interface Repository<T> {
    find(options?: FindOptions): Promise<T[]>;
    get(id: string): Promise<T>;
    getOrFail(id: string): Promise<T>;
    create(input: Partial<T>): Promise<T>;
    update(id: string, input: Partial<T>): Promise<T>;
    remove(id: string): Promise<T>;
    transaction<R>(fn: () => Promise<R>): Promise<R>;
  }
  ```
- [ ] `createRepository(model)` internal factory that generates a typed repository (called by `defineModel`)
- [ ] `db` helper (`packages/data/src/dialect/db.ts`): `getDb()` returns the Kysely instance; `db.transaction()` →
      Kysely transaction (savepoints when nested)
- [ ] Framework-generated uuid primary keys (`f.id()`), enum CHECK emission,
      `timestamps`/`softDelete` defaults
- [ ] Integration tests on **in-memory PGLite** (per test file): CRUD, scopes,
      hooks, aggregates, chunk/cursor, relations, case-mapping round-trip,
      cross-dialect JS-type parity (PGLite; Bun.SQL lane runs when `DATABASE_URL`
      is set)

### Documentation

- `docs/framework/10-database.md#models` — CRUD on the model const
- `docs/framework/10-database.md#transactions` — transaction pattern
- `docs/framework/adr/ADR-0010-kysely-pglite-bunsql.md` — Kysely/PGLite/Bun.SQL engine

### Commit

```
feat(data): implement Kysely adapter, compiler, and built-in repository
```

---

## Batch 2.3 — Migrations

**Skills:** `database-migration`

**Description:** Implement the migration system: `defineMigration`, generate
from model IR, apply, status, rollback. The migration builder compiles to
Kysely's schema builder; generation and drift diff the model IR against live
introspection (Kysely catalog reads plus `pg_constraint` for CHECK constraints
behind `f.enum(...)`).

### Checklist

- [ ] Create `packages/data/src/migrations/define-migration.ts`
- [ ] `defineMigration(name, up)` factory
- [ ] Migration builder: `db.createTable(name, columns)`, `db.addColumn(table, column)`, `db.dropTable(name)`, `db.addIndex(table, columns)`, etc. — compiled via Kysely's schema builder
- [ ] Create `packages/data/src/migrations/migrate.ts`:
  - `migrate()` — apply pending migrations (single connection under PGLite)
  - `migrateStatus()` — list applied/pending
  - `migrateDown()` — rollback last batch
  - `migrateGenerate()` — generate migration from model IR drift (introspection diff, incl. `pg_constraint` CHECK reads)
- [ ] Enum evolution: adding a value regenerates the CHECK constraint transactionally (no `ALTER TYPE`)
- [ ] Migration files live in `src/database/migrations/`
- [ ] Integration tests on in-memory PGLite: generate → apply → status → down, plus a drift case with an out-of-date CHECK

### Documentation

- `docs/framework/10-database.md#migrations-and-seeding` — migration workflow
- `docs/framework/10-database.md#drift` — drift detection

### Commit

```
feat(data): implement migration system with drift detection
```

---

## Batch 2.4 — Seeders + factories `[parallel with 2.3]`

**Skills:** `test-driven-development`

**Description:** Implement seeders for deterministic data population and
factories for test data generation.

### Checklist

- [ ] Create `packages/data/src/seeders/define-seeder.ts`
- [ ] `defineSeeder(handler)` — idempotent data population (no string name — const is identity)
- [ ] Create `packages/data/src/factories/define-factory.ts`
- [ ] `defineFactory(model, generator)` — deterministic test data
- [ ] Factory helpers: `f.sequence(n => ...)`, `f.lorem(paragraphs)`, `f.date()`, `f.uuid()`
- [ ] `seed()` command: run all seeders in order
- [ ] Tests: seed → re-seed (no duplicates)

### Documentation

- `docs/framework/10-database.md#seeders` — seeder pattern
- `docs/framework/10-database.md#factories` — factory pattern

### Commit

```
feat(data): implement seeders and factories
```

---

## Batch 2.5 — Package exports

**Skills:** `clean-architecture`

**Description:** Finalize all exports and verify gates.

### Checklist

- [ ] Export all public surface from `packages/data/src/index.ts`:
      `defineModel`, `defineMigration`, `defineSeeder`, `defineFactory`,
      `db`
- [ ] Verify engine-seal test still passes (kysely/PGLite/Bun.SQL imports
      sealed in `dialect/*.ts` and `query/*.ts` only)
- [ ] Verify graph gate still passes

### Documentation

- `docs/framework/06-package-map.md` — @kwivajs/data surface
- `docs/framework/10-database.md#database-setup` — configuration

### Commit

```
feat(data): finalize package exports
```

---

## M2 gate

```bash
cd packages/data
bun run typecheck
bun test
cd ../..
bun test test/functionality/
```

Create changeset: `@kwivajs/data` — minor bump — "Model DSL with built-in CRUD, auto-exposed REST endpoints, migrations, seeders, and factories."

### What DONE looks like

- `packages/data/src/model/define-model.ts` exports `defineModel` with full field builder
- `defineModel` returns a model with fluent typed query builder providing CRUD
- Query builder uses typed field callbacks (`f => f.field`) for full TypeScript safety
- Auto-exposed REST endpoint specs at `/api/{pluralized-model-name}` (`rest.ts`; mounted by `@kwivajs/http` at M3)
- No separate `defineRepository` export — CRUD is part of `defineModel`
- `packages/data/src/migrations/migrate.ts` exports `migrate`, `migrateStatus`, `migrateDown`, `migrateGenerate`
- `packages/data/src/seeders/define-seeder.ts` and `factories/define-factory.ts` export seeders/factories
- Kysely, PGLite, and `bun:sql` imports sealed in `dialect/*.ts` (+ `query/*.ts`
  for Kysely types) only
- Tests run on in-memory PGLite; optional `DATABASE_URL` lane covers the
  Bun.SQL dialect
- All type-check and pass tests
- Engine-seal and graph gates pass
- Changeset created
