# 00 — Repository and package inventory

**Status:** Verified from source; package role summaries are interpretations of
the code.

## Workspace

- Runtime and package manager: Bun 1.4 (`package.json` engines).
- Workspaces: `packages/*`, `examples/*`.
- Internal deps use `workspace:*`; public packages publish as `@kwivajs/*`.
- Root gates: `bun run workspace <build|test|typecheck|lint>` via
  `scripts/workspace.ts`; `bun run ci` via `scripts/ci-validate.ts`.
- Strict TypeScript from the root `tsconfig.json`.

## Packages that participate in the data engine

| Package                 | Role in data access                                                                                                                                                                                             | Evidence                                                                    |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `@kwivajs/data`         | The entire ORM and data engine: model DSL, IR compilation, query builder, SQL grammar, hydration, relations, transactions, migrations, seeders, factories, REST specs, search helpers, PGlite/Bun SQL dialects. | `packages/data/src` (149 files)                                             |
| `@kwivajs/core`         | Owns the frozen `ModelDefinition` IR types, `FieldKind`/`RelationKind`, errors, and the AsyncLocalStorage transaction scope (`runInTransaction`, `onTransactionCommit`, `flushTransactionCommit`).              | `packages/core/src/model/*`, `packages/core/src/context/transaction-als.ts` |
| `@kwivajs/http`         | Mounts the REST route specs emitted by `@kwivajs/data`; passes request access into handlers.                                                                                                                    | `packages/data/src/rest/routes.ts` header; http router                      |
| `@kwivajs/jobs-pg-boss` | Consumes the ambient PGlite instance via `getPglite()` for its native adapter.                                                                                                                                  | `packages/data/src/dialect/pglite.ts:57-64`                                 |
| `@kwivajs/cli`          | Discovery of models/migrations/seeders and the `kwiva migrate                                                                                                                                                   | seed                                                                        | db:show` commands. | `packages/cli/src/commands` |
| `@kwivajs/testing`      | Test-facing helpers around app boot and database setup.                                                                                                                                                         | `packages/testing/src`                                                      |

## `@kwivajs/data` internal domains (actual boundaries)

| Folder                   | Responsibility                                                                                                                                                                                                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dialect/`               | The only place importing engines: `kysely.ts` (adapter selection, ambient DB, error mapping, Kysely re-export funnel), `pglite.ts` (first-party PGlite dialect), `bun-sql.ts` (custom Kysely dialect/driver for Bun SQL), `config.ts` (database/tenancy section types).                           |
| `runtime/`               | `transaction.ts` (AsyncLocalStorage transaction scope over Kysely controlled transactions + core callbacks), `db.ts` (`db` helper, tenant-safe `upsert`).                                                                                                                                         |
| `model/`                 | `define-model.ts`, `fields.ts`, `compile-ir.ts`, `register.ts`/`registry.ts`, `hooks.ts`, `casts.ts`, `derived.ts`, `concerns/*` (class, statics, partition, indexes, system fields), `instance/*` (hydration, persistence, dirty, serialization, fluent helpers, pivot writes, keys, internals). |
| `query/`                 | `builder.ts` (fluent class shell), `compiler.ts` (state types + binding resolution), `grammars/pg.ts` (state → Kysely), `processors/` (execute + hydrate), `hydrate.ts`, `naming.ts`, `globals.ts`, `clauses/*`, `actions/*`, `subquery.ts`, `repository.ts`.                                     |
| `relations/`             | Batched loaders (`belongs-to`, `has-many`, `many-to-many`, `through`, `polymorphic`), `loader.ts`, `planner.ts` (eager-load walk), `plans.ts` (SQL shapes for `has`/`whereHas`/`withCount`), `constraints.ts`, `shared.ts`.                                                                       |
| `migrations/`            | `runner.ts`, `define-migration.ts`, `generate.ts` (IR drift), `introspect.ts`, `render.ts`, `phases.ts`, `capability.ts`, `searchable.ts`, `ddl/*`, `ops/*` (core, laravel, advanced, columns, indexes, enums, extensions, views, rls, postgres18, sql).                                          |
| `rest/`                  | Route specs, query parsing, pagination, schemas.                                                                                                                                                                                                                                                  |
| `seeders/`, `factories/` | Seeder/factory definitions and execution.                                                                                                                                                                                                                                                         |
| `search/`                | Search config validation and cross-model search helpers.                                                                                                                                                                                                                                          |

## Dependency graph (data-relevant)

```mermaid
graph TD
  core["@kwivajs/core (IR types, errors, transaction ALS)"]
  data["@kwivajs/data (ORM, query, migrations)"]
  kysely["kysely 0.29.9 (compiler, schema, introspection)"]
  pglite["@electric-sql/pglite 0.6.3"]
  bunsql["Bun SQL (bun runtime)"]
  pluralize["pluralize 8"]

  data --> core
  data --> kysely
  data --> pglite
  data --> pluralize
  data --> bunsql
  http["@kwivajs/http"] --> data
  jobs["@kwivajs/jobs-pg-boss"] --> data
  cli["@kwivajs/cli"] --> data
```

## Key facts

- The engine seal is real: `kysely` is imported only in `dialect/*` and as
  types in `query/*`; `@electric-sql/pglite` only in `dialect/pglite.ts`;
  `bun:sql` only in `dialect/bun-sql.ts`.
- `@kwivajs/data` is the sole SQL-writing package (ADR-0020 keeps Postgres FTS
  here).
- The public barrel (`src/index.ts`) exposes the model, query, migration,
  seeder, factory, search, runtime `db`, and dialect config surfaces. It does
  not expose the Kysely instance or raw `sql` tag.
- The database handle is process-global (`dialect/kysely.ts` ambient), with an
  app-owned override read from `@kwivajs/core` context. This is the known R-03
  weakness recorded in `engineering/v1-readiness/15-orm-and-database.md`.
