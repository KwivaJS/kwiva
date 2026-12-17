# Plan — Kysely + PGLite (dev) + Bun.SQL (prod) as the data engine

**Status**: Approved for execution · **Date**: 2026-09-27
**ADR**: new `ADR-0010-kysely-pglite-bunsql.md`; `ADR-0003-mikroorm-data-engine.md` marked Superseded.
**Scope**: documentation + phase-plan changes only. No implementation code exists yet
(implementation starts at milestone M2, `docs/phases/M2-data.md`).

> **Amended 2026-10-01 by `docs/plans/convention-assembly-revision.md`
> (ADR-0013).** `defineDatabase` is no longer a factory — the database is a
> plain section in `src/config/database.ts` (type `DatabaseConfig`). The
> driver split, dialect seals, and query-builder decisions in this plan are
> unchanged; where this plan shows `defineDatabase({...})`, read it as the
> `database` config section.

---

## 1. Goal

Replace **MikroORM** as the data engine with a **Kysely**-based stack:

| Role                                           | Engine                                                           | When                   |
| ---------------------------------------------- | ---------------------------------------------------------------- | ---------------------- |
| Query builder / schema builder / introspection | **Kysely** (0.29.x)                                              | always                 |
| Database (dev/test, default)                   | **PGLite** (`@electric-sql/pglite`, 0.5.x) — embeddable Postgres | dev, tests, zero-setup |
| Database (production)                          | **Bun.SQL** (Bun runtime built-in, native client)                | prod / real Postgres   |

Driver scope collapses to **Postgres-only**: both dialects speak PG dialect SQL, so the
driver map no longer carries SQLite/MySQL variants.

### In scope

- Engine decision recorded as **ADR-0010**; ADR-0003 superseded.
- Every doc that names MikroORM/SQLite/MySQL as engine truth.
- **M2 phase plan** rewritten for the Kysely adapter, join planner, Kysely-native
  migrations, and PGLite test strategy.
- Engine-seal / graph-gate expectations updated (engine list in `AGENTS.md` and
  `docs/engineering-coding-standard.md`).
- This plan document itself.

### Out of scope (deferred explicitly, see §10)

- Writing implementation code (M2 executes this plan).
- Auth/job/queue engines (unchanged; their ADRs are scheduled with their milestones).
- `LISTEN`/`NOTIFY`-backed features (Bun.SQL exposes it; a future events/queue design
  may adopt it — not now).

---

## 2. Decisions (locked)

Each decision below was confirmed before this plan was written.

### D1 — Postgres-only driver map

`defineDatabase` supports exactly two drivers:

- `pglite` — dev/test default; embeddable Postgres (WASM), persists to a data dir.
- `postgres` — production; Bun.SQL connecting to a real Postgres server.

`sqlite` and `mysql` leave the driver map, the migration dialects, and all docs.
Consequence: **one SQL dialect** to generate, introspect, and diff — this is the
main payoff (drift detection and `migrate:generate` stay tractable).

### D2 — Kysely is the only query engine

No ORM layer, no unit-of-work, no identity map. Kysely provides: query compilation,
schema builder, transactions API, database introspection. Everything else the model
promise needs (relations, eager loading, hydration, naming, tenancy injection) is
**framework-owned code inside `@kwivajs/data`**.

### D3 — Dev/test = PGLite; prod = Bun.SQL

- **Dev**: `new PGlite('./var/pgdata')` — persists to the native filesystem; dev data
  survives restarts, zero external services.
- **Tests**: `new PGlite()` — in-memory, one isolated instance per test file.
- **Prod**: `new SQL(...)` from `bun` — connection pool, prepared statements, TLS.

PGLite runs on a **single exclusive connection** (its model); Kysely's first-party
`PGliteDialect` serializes work onto it. Acceptable for dev/test; prod gets the
Bun.SQL pool.

### D4 — Vendor the Bun.SQL dialect in-house

We do **not** add `kysely-bun-sql` or `@bunit/qb` as dependencies. We implement a
~200-line dialect inside `@kwivajs/data` (`bun-sql-dialect.ts`), using Kysely's own
`PostgresAdapter` / `PostgresIntrospector` / `PostgresQueryCompiler` and a custom
`Driver` over Bun's `SQL` client.

Rationale (verified 2026-09-27):

| Package          | Version         | Peer `kysely` | Note                                                                                    |
| ---------------- | --------------- | ------------- | --------------------------------------------------------------------------------------- |
| `kysely`         | 0.29.6 (latest) | —             | ships first-party `PGliteDialect` (confirmed in published `dist/dialect/pglite/*`)      |
| `kysely-bun-sql` | 0.2.0           | `^0.28.8`     | peer range excludes current kysely; would force a 0.28 pin or a fork; single maintainer |
| `@bunit/qb`      | 0.0.4           | `^0.28.11`    | same pin problem; 0.0.x maturity; multi-DB surface wider than our scope                 |

Vendoring keeps the kysely version under our control, keeps engine seams ours
(ADR-0009), and the dialect is small enough to own. `kysely-bun-sql`'s design is the
credited reference implementation (MIT). Revisit only if maintenance burden grows.

### D5 — App-facing surface unchanged (model IR additive-only)

The fluent surface, the field builder, `defineModel`, `defineMigration`,
`defineSeeder`, `defineFactory`, auto-exposed REST endpoints, scopes, hooks, and
tenancy scoping keep their documented signatures (`10-database.md`, `07-feature-catalog.md`).
Only the machinery underneath changes. **M2 Batch 2.1 (field builder/IR) is
unaffected**; the query compiler, adapter, migrations, and join planner are where the
swap lands.

### D6 — Framework join planner for relations

Kysely has no relation loading. `@kwivajs/data` owns:

- `belongsTo` → FK column + to-one join or batched `whereIn` follow-up.
- `hasMany` → batched `whereIn` follow-up (no N+1) or LEFT JOIN when opted in.
- `manyToMany` → framework-managed pivot table (two FKs + composite PK), join via pivot.
- `.with(...)` eager loading at query level; instance `.load()` for lazy loading.
- Nested eager loads handled breadth-first (one follow-up query per relation per depth).

### D7 — snake_case columns, camelCase fields

Model fields stay camelCase (`publishedAt`); stored columns are snake_case
(`published_at`). The framework owns the mapping in exactly two places:

1. **Compile time** — the fluent layer translates `f => f.publishedAt` refs to
   `published_at` before the query reaches Kysely (where/orderBy/select/join/groupBy).
2. **Hydration** — result rows are mapped `snake_case → camelCase` in one `hydrate()`
   funnel used by `get/first/find/pluck/value` and the auto-exposed REST endpoints.

Rationale: neither Kysely nor Bun.SQL transforms case — Bun's own docs list
column-name transforms as _unfinished roadmap_. Postgres convention and the
Laravel-shaped docset (raw SQL in docs, `db:show`, migration files) all read
snake_case. Table names: `snake_case(pluralize(constName))` (`Post` → `posts`,
`BlogPost` → `blog_posts`), matching the documented `/api/{pluralized-model-name}`.

### D8 — `f.id()` = framework-generated uuid

`f.id()` maps to a `uuid` primary key generated **app-side** (`crypto.randomUUID()`)
before insert. Matches `ownerId: f.uuid()` foreign keys, needs no sequence or
`RETURNING`, is multi-instance safe, and behaves identically on both dialects
(no `pgcrypto` dependency on PGLite).

### D9 — Enums = `text` + `CHECK`

`f.enum('draft', 'published')` maps to `text` + a `CHECK (col IN (...))` constraint.
Adding a value rewrites the constraint inside a normal (transactional) migration,
whereas `ALTER TYPE ... ADD VALUE` is transaction-hostile and hard to diff.
Kysely's `ColumnDefinitionBuilder.check()` compiles it; introspection for drift reads
`pg_constraint` directly (Kysely's introspector does not expose CHECK — §4.11).

### D10 — Remaining type mappings (recorded here, spec'd in ADR-0010)

| Field DSL                    | PG column                             | JS type (hydrated) | Notes                                                                                   |
| ---------------------------- | ------------------------------------- | ------------------ | --------------------------------------------------------------------------------------- |
| `f.id()`                     | `uuid` PK                             | `string`           | framework-generated (D8)                                                                |
| `f.string()`                 | `text`                                | `string`           | length limits deferred (no `.max()` yet)                                                |
| `f.text()`                   | `text`                                | `string`           |                                                                                         |
| `f.integer()`                | `integer`                             | `number`           |                                                                                         |
| `f.bigint()`                 | `bigint`                              | `bigint`           | Bun.SQL client configured `bigint: true`; hydrator normalizes PGLite's default to match |
| `f.float()`                  | `double precision`                    | `number`           |                                                                                         |
| `f.boolean()`                | `boolean`                             | `boolean`          |                                                                                         |
| `f.date()`                   | `date`                                | `Date`             | hydrator normalizes driver string → `Date`                                              |
| `f.time()`                   | `time`                                | `string`           | `HH:MM:SS`                                                                              |
| `f.dateTime()`               | `timestamptz`                         | `Date`             | always timezone-aware                                                                   |
| `f.enum(...)`                | `text` + `CHECK`                      | `string`           | D9                                                                                      |
| `f.json()`                   | `jsonb`                               | parsed value       | hydrator `JSON.parse`s if the driver returns a string — parity verified per dialect     |
| `f.belongsTo(rel)`           | `{rel}_id uuid` + FK                  | hydrated relation  | FK column named `snake_case(rel)_id`                                                    |
| `f.hasMany` / `f.manyToMany` | — / pivot table                       | collection         | pivot: `{a_id, b_id}` composite PK                                                      |
| `timestamps` option          | `created_at`/`updated_at timestamptz` | `Date`             | default `now()`, framework-managed                                                      |
| `softDelete` option          | `deleted_at timestamptz null`         | `Date \| null`     | default scope filters it                                                                |

Cross-dialect parity for every JS type is an explicit M2 test (PGLite vs Bun.SQL).

---

## 3. Verified ecosystem facts

Sources fetched 2026-09-27:

- **Bun.SQL** — `bun.com/docs/runtime/sql.md`: `new SQL(url | opts)`; pool opts
  (`max`, `idleTimeout`, `maxLifetime`, `connectionTimeout`); `sql.begin(async tx => …)`
  with `tx.savepoint(...)`; `reserve()/release()` for exclusive pooled connections;
  `unsafe(sql, params)` for compiled `$1` bindings; `.simple()` for multi-statement SQL
  (migration files); `bigint: true`; typed errors (`SQL.PostgresError.code`, plus
  connection/auth/transaction error families); env auto-detection (`DATABASE_URL`,
  `PGHOST`/`PGPORT`/…); `LISTEN`/`NOTIFY`; `--sql-preconnect` runtime flag.
  **Roadmap note**: column/type case transforms not implemented → D7 is mandatory.
- **Kysely `PGliteDialect`** — first-party; config `{ pglite: PGlite | (() => PGlite), onCreateConnection? }`,
  lazy instance creation supported; present in published `kysely@0.29.6` dist
  (verified via jsdelivr file list).
- **Kysely `PostgresDialect`** — bound to node-postgres `pg` (`pool`), so it is
  **not** reusable for Bun.SQL; our vendored driver replaces only the `Driver`
  half while reusing the PG adapter/compiler/introspector. (Reference: the
  `kysely-bun-sql` implementation does exactly this shape.)
- **PGlite** — `pglite.dev`: full Postgres in WASM, <3MB gzipped, works in
  Node/**Bun**/Deno; `new PGlite('./path/to/pgdata')` persists to the native
  filesystem, `new PGlite()` is in-memory; single exclusive connection; extension
  loading available (not needed — D8 removes the pgcrypto need).
- **`kysely-bun-sql`** — MIT, zero runtime deps, Bun ≥1.3, peer kysely `^0.28.8`;
  driver uses `reserve()/release()` + `unsafe()`; integration tests gated on
  `DATABASE_URL` (the pattern we adopt for our opt-in dialect tests).
- **`@bunit/qb`** — 0.0.4, peer kysely `^0.28.11`; rejected as a dependency (D4).

Version matrix recorded in ADR-0010; pinned at implementation:

```jsonc
// packages/data/package.json (M2)
{
  "dependencies": { "kysely": "^0.29.6" },
  "devDependencies": { "@electric-sql/pglite": "^0.5.8" },
}
```

(`@electric-sql/pglite` is needed at runtime for `driver: 'pglite'`; it is a direct
dependency of `@kwivajs/data`, never imported by app code.)

---

## 4. Target architecture

### 4.1 Package topology and seal

All engines below live **only** inside `@kwivajs/data`:

```
@kwivajs/data
├─ kysely            (query/schema/introspection — the only SQL compiler)
├─ @electric-sql/pglite  (dev/test database; used via Kysely's PGliteDialect)
├─ bun:sql           (prod database; used via our vendored dialect)
└─ everything else   (model IR, fluent layer, join planner, hydration,
                      migrations, seeders, tenancy injection) — framework code
```

App code and every other `@kwivajs/*` package continue to import only the
`defineX` surface. Engine-seal gate (`test/functionality/engine-imports.test.ts`):
`kysely` and `@electric-sql/pglite` allowed only under `packages/data/src/**`
(further: dialect files); `bun`'s `SQL` import allowed only in
`bun-sql-dialect.ts` (carve-out as a runtime built-in — the gate must treat
`import { SQL } from 'bun'` as sealed, not banned outright).

### 4.2 File layout (`packages/data/src`)

```
src/
├─ index.ts                 # public surface: defineModel, defineMigration, defineSeeder,
│                           # defineFactory, db helpers (Kwiva-owned types only)
├─ define-model.ts          # field builder + IR (M2 2.1 — unchanged from current plan)
├─ dialect/
│  ├─ kysely.ts             # the ONLY file importing 'kysely' primitives directly;
│  │                        # creates Kysely instance per config, lazy dialect selection
│  ├─ pglite.ts             # only file importing @electric-sql/pglite (wraps PGliteDialect)
│  └─ bun-sql.ts            # only file importing { SQL } from 'bun' — vendored dialect
│     ├─ BunSqlDialect      # implements Dialect: PG adapter/compiler/introspector + custom Driver
│     ├─ BunSqlDriver       # acquireConnection → client.reserve(); release → release();
│     │                     # beginTransaction/commit/rollback via SQL on reserved conn;
│     │                     # savepoints for nested transactions
│     └─ BunSqlConnection   # executeQuery → client.unsafe(sql, parameters); stream → chunked unsafe
├─ query/
│  ├─ compiler.ts           # fluent builder → Kysely query (D7 case translation happens here)
│  ├─ hydrate.ts            # row → camelCase model instance (single funnel, D7)
│  └─ naming.ts             # snakeCase/pluralize/identifier quoting — one source of truth
├─ relations/
│  ├─ planner.ts            # join planner (D6): to-one joins, batched to-many, pivots
│  └─ loader.ts             # .with() breadth-first eager loader, instance .load()
├─ repository.ts            # createRepository(model) — the const's fluent surface,
│                           # compiling to query/compiler + relations/planner
├─ migrate.ts               # migrate / migrateStatus / migrateDown / migrateGenerate
│                           # (Kysely schema builder + introspection + pg_constraint reads)
├─ define-migration.ts      # defineMigration + migration builder DSL (unchanged surface)
├─ define-seeder.ts         # unchanged
└─ define-factory.ts        # unchanged
```

Rule: **each engine has exactly one import file** (coding-standard rule 4), and every
export from `index.ts` has an explicit Kwiva-owned return type (rule 3).

### 4.3 Config surface

```ts
// kwiva.config.ts
export default defineConfig({
  database: defineDatabase({
    // dev default
    driver: "pglite",
    dataDir: "./var/pgdata", // omitted → in-memory (tests/scratch)
  }),
});

// production
export default defineConfig({
  database: defineDatabase({
    driver: "postgres",
    url: process.env.DATABASE_URL, // or host/port/database/username/password
    pool: {
      max: 20,
      idleTimeout: 30,
      connectionTimeout: 10,
      prepare: true,
      bigint: true,
    },
  }),
});
```

- `driver` defaults to `'pglite'` when omitted (zero-setup first run).
- `url` omitted under `postgres` → Bun.SQL env auto-detection (`DATABASE_URL`, `PG*`)
  is passed through as a documented convenience.
- `bigint: true` is set internally for both drivers so `f.bigint()` is consistent (D10).
- The old `{ driver: 'sqlite', path: './var/app.db' }` shape is gone; `project-structure.md`
  example updated.

### 4.4 Dialect lifecycle

- **Lazy**: no connection/instance created until the first query (Kysely dialect
  `pglite: () => new PGlite(...)` factory form; Bun.SQL pool opens on first query).
- **Single ambient instance** per app process, created by `defineApp` bootstrap via
  `db` helper; `db.transaction()` delegates to Kysely's transaction API.
- **Shutdown**: `db.destroy()` → PGLite `close()` / Bun.SQL `client.close()`;
  wired into `defineApp`'s shutdown hook.

### 4.5 Vendored Bun.SQL dialect design

```ts
// dialect/bun-sql.ts — sketch, the M2 implementation target
import {
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from "kysely";
import { SQL } from "bun";

export class BunSqlDialect implements Dialect {
  createAdapter() {
    return new PostgresAdapter();
  }
  createQueryCompiler() {
    return new PostgresQueryCompiler();
  }
  createIntrospector(db) {
    return new PostgresIntrospector(db);
  }
  createDriver() {
    return new BunSqlDriver(this.#client);
  }
}

class BunSqlDriver implements Driver {
  async acquireConnection() {
    const conn = await this.#client.reserve(); // exclusive pooled connection
    return new BunSqlConnection(conn);
  }
  async beginTransaction(conn) {
    await conn.raw("begin");
  }
  async commitTransaction(conn) {
    await conn.raw("commit");
  }
  async rollbackTransaction(conn) {
    await conn.raw("rollback");
  }
  async savepoint(conn, name) {
    await conn.raw(`savepoint ${name}`);
  } // nested tx
  async releaseSavepoint(conn, name, rollback) {
    /* release / rollback to */
  }
  async releaseConnection(conn) {
    conn.release();
  } // back to pool
}

class BunSqlConnection implements DatabaseConnection {
  async executeQuery({ sql, parameters }) {
    try {
      return await this.#conn.unsafe(sql, parameters);
    } catch (e) {
      // $1-style compiled params
      throw mapPostgresError(e);
    } // §4.14
  }
  async *streamQuery({ sql, parameters }) {
    /* chunked unsafe / cursor; see §8 risk R4 */
  }
}
```

Reference implementation credit: `kysely-bun-sql` (MIT) — same reserve/release +
`unsafe()` + PG adapter/compiler shape; we implement and test it ourselves (D4).

### 4.6 Naming rules (single source: `query/naming.ts`)

| Input            | Rule                                                             | Example                        |
| ---------------- | ---------------------------------------------------------------- | ------------------------------ |
| table            | `snakeCase(pluralize(entityName))`                               | `BlogPost` → `blog_posts`      |
| column           | `snakeCase(fieldName)`                                           | `publishedAt` → `published_at` |
| FK column        | `snakeCase(relationName) + '_id'`                                | `author` → `author_id`         |
| pivot            | `snake_case(a) + '_' + snake_case(b)` two FK cols + composite PK | `post_tag`                     |
| index/constraint | `{table}_{cols}_{kind}`                                          | `posts_slug_unique`            |
| CHECK (enum)     | PG default naming `{table}_{col}_check` (unnamed in DDL)         |                                |

### 4.7 Fluent → Kysely compilation map

| Fluent call                                    | Kysely                                                                                                                                             |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Post.where(f => f.views, '>', 100)`           | `selectFrom('posts').where('views', '>', 100)`                                                                                                     |
| `.where([...])` / `.orWhere(...)`              | chained / `eb.or(...)`                                                                                                                             |
| `.whereIn/.whereNull/.whereBetween/.whereLike` | matching `where` variants                                                                                                                          |
| `.orderBy(f => f.createdAt, 'desc')`           | `orderBy('created_at', 'desc')`                                                                                                                    |
| `.limit/.offset`                               | `.limit/.offset`                                                                                                                                   |
| `.select(f => f.title)`                        | `.select(['title'])` then hydrate                                                                                                                  |
| `.get/.first`                                  | `.execute()` / `.executeTakeFirst()`                                                                                                               |
| `.find(id)`                                    | `where('id', '=', id).executeTakeFirst()`                                                                                                          |
| `.count/.sum/.avg/.max/.exists`                | `selectNoFrom` aggregates / `exists`                                                                                                               |
| `.pluck/.value`                                | `select(col)` → hydrate values                                                                                                                     |
| `.insert/.create`                              | `insertInto(...).values(...).returningAll()` (id pre-generated)                                                                                    |
| `.update`                                      | `updateTable(...).where(...).returningAll()`                                                                                                       |
| `.delete`                                      | `deleteFrom(...).where(...)`                                                                                                                       |
| `.chunk(n, cb)` / `.lazy(n)`                   | batched `limit/offset` windows (stable under pglite; see R4)                                                                                       |
| `.cursor()`                                    | `.orderBy('id')` + `where('id', '>', last)` keyset loop                                                                                            |
| `.join/.leftJoin`                              | Kysely `leftJoin` with quoted snake_case                                                                                                           |
| `scopes`                                       | composed into the same builder chain                                                                                                               |
| hooks (`beforeCreate` …)                       | invoked by repository around the compiled op, inside ambient tx                                                                                    |
| tenancy (`tenantField`)                        | injected as an extra `where('tenant_id', '=', ctx.tenant.id)` in the compiler before user conditions; write paths strip client-supplied `tenantId` |

### 4.8 Relations and eager loading (D6)

- **Planner decides strategy per cardinality**: to-one → single `leftJoin` (or
  subselect when selective), to-many → one batched follow-up
  `whereIn(fk, collectedIds)` per relation, grouped in memory; many-to-many →
  join through the pivot in one query.
- `.with(f => f.author, f => f.comments)` collects relation metadata from the model
  IR at plan time; follow-up queries are issued breadth-first — **exactly one query
  per relation per level**, asserted by an N+1 test.
- Instance `.load('author')` uses the same batch loader.
- Row hydration merges loaded relations onto instances.

### 4.9 Transactions

- `context.db.transaction(fn)` → Kysely `db.transaction().execute(fn)`.
- Nesting: Kysely uses savepoints for nested transactions; Bun.SQL dialect implements
  savepoint SQL on the reserved connection; ambient reuse documented in
  `10-database.md#transactions` (unchanged wording — behavior matches today's spec).
- PGLite: single connection — transactions serialize (fine for dev/test).

### 4.10 Migrations, generation, drift

- **Migration files**: keep the documented builder surface
  (`db.createTable('posts', t => …)`, `addColumn`, `dropTable`, `addIndex`, …) —
  the builder compiles to Kysely's schema builder (dialect-aware).
- **`migrateGenerate()`**: diff model IR vs **live introspection** → emit a migration
  using the builder. Introspection via Kysely `getTables()/getColumns()/getIndices()`
  plus framework SQL against `pg_constraint` for CHECK/PK/unique details Kysely does
  not expose (enums D9 — the known introspector gap; handled by one catalog query in
  `dialect/kysely.ts`).
- **`migrateStatus` / drift**: same diff, reported without writing.
- **Enum evolution**: adding a value → regenerate the CHECK constraint (transactional).
- Both dialects are Postgres → one generator path; **tests run generation against
  in-memory PGLite** (a faithful PG dialect), prod applies the same SQL via Bun.SQL.

### 4.11 Seeders, factories, REST endpoints

Unchanged surfaces (`10-database.md`): seeders upsert by stable key; factories produce
deterministic rows; auto-exposed `/api/{pluralized-model-name}` routes compile through
the same repository + hydration path.

---

## 5. Documentation change set (file-by-file)

| #   | File                                                         | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `docs/plans/kysely-pglite-bunsql.md`                         | **NEW** — this plan                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2   | `docs/framework/adr/ADR-0010-kysely-pglite-bunsql.md`        | **NEW** — Accepted ADR: context, decision (Kysely + PGLite + Bun.SQL, vendored dialect, Postgres-only), rationale, consequences, type-mapping summary, version matrix, source links                                                                                                                                                                                                                                                                                                                                                                                                                |
| 3   | `docs/framework/adr/ADR-0003-mikroorm-data-engine.md`        | Frontmatter `status: Superseded` + header note pointing to ADR-0010 (body kept as historical record)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 4   | `docs/framework/04-stack-decision.md`                        | Stack table row → `Query builder + PG driver layer \| Kysely / PGLite / Bun.SQL \| @kwivajs/data \| ADR-0010`; replace MikroORM "Why" bullet with Kysely/PGLite/Bun.SQL rationale; engine-rules text unchanged                                                                                                                                                                                                                                                                                                                                                                                     |
| 5   | `docs/framework/01-executive-summary.md:42`                  | Data bullet → Kysely + PGLite/Bun.SQL behind `@kwivajs/data` (ADR-0010)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 6   | `docs/framework/03-architecture-overview.md:24,90`           | Sealed-engines diagram line + bootstrap paragraph reference → Kysely/PGLite/Bun.SQL (ADR-0010)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 7   | `docs/framework/05-responsibility-matrix.md:13`              | MikroORM row → Kysely row (query compilation, join planner, hydration, migrations/drift, driver dialects) + new rows: PGLite (dev/test driver), Bun.SQL (prod driver)                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 8   | `docs/framework/06-package-map.md:29`                        | `@kwivajs/data` owns → Kysely behind the model DSL (ADR-0010), dialect files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 9   | `docs/framework/10-database.md`                              | Config section (pglite/postgres drivers, dataDir, pool, env passthrough); "Drivers and the engine boundary" (Kysely/PGLite/Bun.SQL, D7 naming note); migrations section (Kysely schema builder, `pg_constraint` for CHECK drift, enum evolution); "Test and CI data" (in-memory PGLite per file, optional `DATABASE_URL` PG lane); **new "Field types on Postgres" subsection** carrying the D10 mapping table. Query/models/relations/tenancy sections untouched (D5)                                                                                                                             |
| 10  | `docs/framework/project-structure.md:74`                     | `defineDatabase({ driver: 'sqlite', path: … })` → `defineDatabase({ driver: 'pglite', dataDir: './var/pgdata' })`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 11  | `docs/framework/README.md:37`                                | One-paragraph summary: MikroORM → Kysely, plus "PGLite in dev, Bun.SQL in production"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 12  | `docs/framework/adr/ADR-0009-definex-surface-covenant.md:61` | Engine list: `MikroORM (ADR-0003)` → `Kysely/PGLite/Bun.SQL (ADR-0010)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 13  | `docs/engineering-coding-standard.md:5,72`                   | Engine list line + rule 4 generalized to "one file per engine", example `dialect/kysely.ts` / `dialect/pglite.ts` / `dialect/bun-sql.ts` for `@kwivajs/data`                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 14  | `AGENTS.md:18`                                               | Hard-rule engine list: `MikroORM` → `Kysely`, `PGLite`, `Bun.SQL`; `ADR-0001–0005` → `ADR-0001–0005, ADR-0010`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 15  | `docs/phases/M2-data.md`                                     | Batch 2.2 rewritten: `dialect/kysely.ts`, `dialect/pglite.ts`, `dialect/bun-sql.ts` (vendored dialect), `query/compiler.ts` + `hydrate.ts` + `naming.ts`, `relations/*`, repository, error mapping, **tests on in-memory PGLite**; Batch 2.3: Kysely schema-builder migrations + introspection-based generate/drift + `pg_constraint` CHECK reads; Batch 2.5 + gate: engine-seal wording (`kysely`/`@electric-sql/pglite`/`bun:sql` sealed in dialect files), DONE list updated; skill table line 15 (`MikroORM migration patterns` → `Kysely schema/migration patterns`); commit messages updated |
| 16  | `docs/framework/10-database.md#tenancy`                      | No change (scoping point still the compiler) — but the config example inside it (if it names drivers) is checked during execution                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 17  | `docs/phases/M0-foundation.md:91–95`                         | Engine-seal checklist: `'bun'` gains the `SQL`-in-`@kwivajs/data` carve-out; `'@mikro-orm/*'` row → `kysely` / `@electric-sql/pglite` outside `@kwivajs/data`                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 18  | `docs/framework/11-server.md:24`                             | Stale cross-docset `(ADR-0003 middleware doc)` reference (archive numbering) → `(ADR-0001)` — collided with the superseded data ADR                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

Anchor/`grep` sweep after execution: no `MikroORM`/`mikroorm`/`drizzle` left outside
ADR-0003 (superseded historical record) and `docs/research/` (copied provenance);
no `sqlite`/`mysql` driver references outside ADR-0003 history.

---

## 6. Implementation plan (what M2 will build, in order)

Phase-plan file `docs/phases/M2-data.md` carries the authoritative batch detail;
sequence after this plan lands:

1. **2.1 (unchanged)** — `defineModel`, field builder, IR, fluent surface types.
2. **2.2 (rewritten)** — dialect layer + compiler + hydration + naming → green on
   in-memory PGLite: CRUD, aggregates, chunk/cursor, scopes, hooks, case-mapping
   round-trip tests, uuid generation, enum CHECK emission, tenant injection.
3. **2.2b (new sub-batch)** — vendored BunSQL dialect unit tests (driver lifecycle,
   savepoints, error mapping) + **opt-in integration lane**: real Postgres via
   `DATABASE_URL` (docker compose), mirroring `kysely-bun-sql`'s test split.
4. **2.3 (adjusted)** — migration builder → Kysely schema; `migrateGenerate` diff on
   PGLite; `pg_constraint` CHECK introspection; enum value add/rewrite test.
5. **2.4 (unchanged)** — seeders/factories (now with uuid factories).
6. **2.5 (adjusted)** — exports, engine-seal wording, graph gate.
7. **M2 gate** — `bun test` (PGLite) + optional `DATABASE_URL` lane + seal/graph gates.

**Parity suite (new)**: a shared test file runs against _both_ dialects where
available, asserting identical JS types and rows for every field in D10 (R1).

---

## 7. Gates and verification

| Gate                                                    | Expectation                                                                                                                                                                                                                                        |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engine-seal `test/functionality/engine-imports.test.ts` | `kysely`, `@electric-sql/pglite` imports only under `packages/data/src/dialect/` (and query layer for `kysely` types); `{ SQL } from 'bun'` only in `dialect/bun-sql.ts`; updated engine list in AGENTS.md/coding-standard matches the gate's list |
| Graph `test/functionality/graph.test.ts`                | unchanged — no new package edges (PGLite + kysely are deps of `@kwivajs/data` only)                                                                                                                                                                |
| Docs sweep                                              | grep for `MikroORM                                                                                                                                                                                                                                 | mikroorm | drizzle`→ only ADR-0003 (superseded) + research provenance;`driver: 'sqlite'` → zero |
| M2 gate (later)                                         | `bun test` on PGLite; typecheck; optional docker PG lane                                                                                                                                                                                           |

This execution (docs only) verifies: every edited file re-read for coherence,
cross-references resolve (ADR-0010 ↔ ADR-0003 ↔ plan ↔ M2), and the grep sweeps above
pass.

---

## 8. Risks and mitigations

| #   | Risk                                                                               | Mitigation                                                                                                                                  |
| --- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | **Driver type divergence** — PGLite vs Bun.SQL parse jsonb/date/bigint differently | D10 normalizations in `hydrate.ts`; cross-dialect parity test (M2)                                                                          |
| R2  | **Vendored dialect correctness** (savepoints, error classes, pooled release paths) | Credited reference design; unit tests per method + opt-in real-PG integration lane (6.3)                                                    |
| R3  | **CHECK-constraint introspection gap** — Kysely's introspector doesn't expose them | Framework SQL over `pg_constraint` in the adapter; drift test with an out-of-date CHECK                                                     |
| R4  | **Streaming** — `streamQuery` on each driver; PGLite cursor support unverified     | `chunk()`/`lazy()` implemented as keyset/offset batches (stable everywhere); true `.stream()` only where verified — recorded as an M2 spike |
| R5  | **PGLite single connection** — dev concurrency serializes                          | Acceptable for dev/test (documented); prod uses Bun.SQL pool                                                                                |
| R6  | **Performance regressions** (hydration/case mapping per row)                       | Mapping is O(fields) per row, no deep clones; benchmark smoke in M2 optional                                                                |
| R7  | **Future kysely majors** (0.30 beta exists)                                        | We vendor only the tiny driver; adapter/compiler come from kysely — upgrades are one dependency bump                                        |

---

## 9. What does **not** change

- Model IR (additive-only rule, ADR-0009) and every `defineX` signature.
- `10-database.md` query builder, relations, tenancy, seeder/factory sections —
  the documented behavior is preserved; only the mechanics named in §5 move.
- HTTP/router/auth/UI/jobs/events docs — untouched except the engine lists (§5 #5,#6,#11–14).
- `docs/research/` copied provenance files — verbatim, never edited.

---

## 10. Deferred / out of scope

- `.max()`/length constraints on `f.string()` (schema richness) — later additive IR work.
- `LISTEN`/`NOTIFY` integration for events/cache invalidation.
- PGLite extensions (pgvector etc.) and PGLite socket mode.
- MySQL/SQLite as first-class drivers (explicitly dropped, D1; reversible via an ADR
  amendment if ever needed).
- `f.time()` zone semantics, generated columns, partial indexes — additive later.

---

## 11. Execution checklist (this session — docs only)

- [x] Write `docs/plans/kysely-pglite-bunsql.md` (this file)
- [x] Write `docs/framework/adr/ADR-0010-kysely-pglite-bunsql.md`
- [x] Mark ADR-0003 superseded
- [x] Edit files per §5 table (#4–#15, plus #17–#18 discovered during execution)
- [x] Grep sweeps per §7
- [x] Final coherence pass: ADR-0010 ↔ plan ↔ M2 ↔ 10-database config sample
