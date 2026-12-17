---
title: ADR-0010 — Kysely + PGLite + Bun.SQL as the data engine
status: Accepted
date: 2026-09-27
scope: @kwivajs/data
---

# ADR-0010 — Kysely + PGLite + Bun.SQL as the data engine

## Context

Kwiva apps persist models with relations, transactions, and migrations, and they
need generated artifacts (migration files, seed data) that stay in sync with the
model definitions. Application code must express persistence through the
framework's model DSL and stay independent of the underlying engine, so schema
changes, driver selection, and upgrade paths remain contained.

ADR-0003 chose MikroORM as the engine. Before any implementation exists (M2 has
not started), the engine choice is revised: a Kysely-based stack covers the same
surface with less machinery, a runtime-native production driver, and a
zero-setup embedded database for development and tests. This ADR supersedes
ADR-0003.

## Decision

`@kwivajs/data` is built on **Kysely** as the sole query/schema/introspection
engine, with a two-dialect, **Postgres-only** driver map:

- **Dev/test — PGLite** (`@electric-sql/pglite`) through Kysely's first-party
  `PGliteDialect`. Dev persists to `./var/pgdata` (native filesystem, survives
  restarts); tests use isolated in-memory instances. No external services.
- **Production — Bun.SQL** (Bun's native `SQL` client) through a
  **vendored dialect** in `@kwivajs/data` (`dialect/bun-sql.ts`): a custom
  `Driver` over `client.reserve()/release()` + `unsafe(sql, parameters)`,
  reusing Kysely's `PostgresAdapter`, `PostgresIntrospector`, and
  `PostgresQueryCompiler`. The `kysely-bun-sql` package (MIT) is the credited
  reference implementation; it is **not** a dependency (its peer range
  `kysely ^0.28.8` excludes the current 0.29.x line).

The **model DSL and app-facing surface are unchanged**: `defineModel` with
`f.id()`/`f.string()` and the `.optional()`, `.default()`, `.unique()` chain
helpers, the fluent typed query builder, relations, scopes, hooks, `defineMigration`,
`defineSeeder`, and generated REST routes. Kysely never appears in app code.

What was ORM-provided and becomes framework-owned inside `@kwivajs/data`:

- the **fluent → Kysely query compiler**, including tenant-scope injection;
- **naming**: camelCase model fields ↔ snake_case columns, singular const ↔
  plural table (`snakeCase(pluralize(name))`), FK/pivot/index names;
- a **join planner** for `belongsTo`/`hasMany`/`manyToMany`, `.with()` eager
  loading, and instance `.load()` (batched follow-ups, no N+1);
- **hydration** — one funnel mapping driver rows to camelCase model instances
  with normalized JS types;
- **migrations**: a builder compiling to Kysely's schema builder; generation and
  drift via introspection plus direct `pg_constraint` reads (Kysely's
  introspector does not expose CHECK constraints);
- **type mappings**: `f.id()` → framework-generated `uuid`; `f.string()` →
  `text`; `f.bigint()` → `bigint` (client `bigint: true`, normalized in the
  hydrator); `f.dateTime()` → `timestamptz`; `f.json()` → `jsonb`; `f.enum(...)`
  → `text` + `CHECK (col IN (...))` — chosen over native PG enums because
  `ALTER TYPE ... ADD VALUE` is transaction-hostile inside migrations.

`sqlite` and `mysql` leave the driver map: one SQL dialect to generate,
introspect, and diff. Dialect selection, pooling, lazy instance creation, and
shutdown live in `@kwivajs/data`; apps pick a driver in config, not in code.

## Rationale

- **One dialect, twice.** PGLite and Bun.SQL are both real Postgres, so dev,
  test, and production run the same SQL, the same migrations, and the same
  introspection path — drift detection and `migrateGenerate` stay tractable.
- **Zero-setup development.** An embeddable Postgres file beats an external
  service or a non-Postgres dev database that hides dialect bugs.
- **Runtime-native production driver.** Bun.SQL ships with Bun: pooling,
  prepared statements, transactions/savepoints, typed errors, TLS, and env
  auto-detection without a Node-shim driver stack.
- **Kysely as the compiler, not the model.** We keep full control of the model
  promise (relations, hydration, naming, tenancy) while outsourcing SQL
  compilation, schema building, and introspection to a maintained engine.
- **Owned seams.** The vendored dialect is ~200 lines and keeps the engine
  boundary ours (ADR-0009); dependencies with stale peer ranges do not get a say
  in our kysely version.

## Consequences

- Database intent stays in `defineModel`; migrations and seed artifacts are
  generated and drift-checked by the CLI rather than hand-maintained.
- The fluent surface and model IR (additive-only, ADR-0009) are untouched;
  M2 Batch 2.1 is unaffected — the swap lands in the adapter, compiler,
  join planner, and migration batches.
- Driver-specific behavior is owned by `@kwivajs/data`; two dialects only
  (`pglite`, `postgres`), with cross-dialect JS-type parity asserted by tests.
- The engine-seal gate learns three engines (`kysely`, `@electric-sql/pglite`,
  `bun:sql`), each importable only inside `@kwivajs/data`'s dialect/query files.
- Length-limited strings, `LISTEN`/`NOTIFY` features, and non-Postgres drivers
  are explicitly deferred to later additive work.

**Related**: ADR-0003 (superseded), ADR-0009, `docs/plans/kysely-pglite-bunsql.md`,
`docs/framework/10-database.md`, `docs/phases/M2-data.md`
