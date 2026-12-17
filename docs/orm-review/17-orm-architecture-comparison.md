# 17 — ORM architecture comparison

**Status:** Kwiva facts are source-verified. Comparisons to Eloquent, Kysely,
Drizzle, MikroORM, Prisma, Bun SQL and PGlite rely on established knowledge of
those systems; their source was not vendored in this repository and was not
inspected here.

## Laravel Eloquent

Studied ideas: Active Record model classes, attribute casting/accessors,
dirty tracking, relation definitions and eager loading, local/global scopes,
model events, transactions, schema builder, migrations, mass assignment.

Valuable for Kwiva: conventions (table/FK/pivot naming), instance API
ergonomics, scopes, `with()`/`whereHas`, mass-assignment guards, lifecycle
hooks, migration DSL.

PHP-specific or not worth copying: magic `__get/__call` dispatch, per-request
global container, mutable builder reuse without immutability, heavy event
dispatcher coupling.

## Kysely

Studied: immutable query builders, operation-node tree, query compiler,
dialect/driver/adapter boundaries, connection providers, transaction builder,
plugins, schema builder, introspection, type inference.

Kwiva already uses Kysely correctly as the compiler. Keep delegating SQL
compilation, schema building, introspection, savepoint SQL compilation and
transaction plumbing contracts. Do not reimplement them in Kwiva.

## Drizzle ORM

Studied: schema-first TypeScript definitions, SQL-like builder, relations
helpers, driver packages, prepared statements, `sql` template, migrations.

Lesson for Kwiva: SQL transparency and an explicit `sql` escape hatch are
valuable; schema definitions can stay declarative. Avoid: fragmenting the API
across per-database drivers and requiring users to assemble the runtime.

## MikroORM

Studied: identity map, unit of work, change-set tracking, entity lifecycle,
persistence context, transaction boundaries, hydration.

Lesson: change tracking and identity have real costs and complexity. Kwiva's
Active Record + snapshot dirty tracking is appropriate for v1; a unit of work
should not be added unless a concrete need appears. Take lifecycle rigor, not
the machinery.

## Prisma

Studied: schema file, generated client, typed queries, relations, transactions,
migrations, error model.

Lesson: end-to-end cohesion matters. Avoid the generated-client approach: it
fights the framework's runtime-defined models and freezes SQL capabilities.

## Bun SQL and PGlite

Bun SQL: native pool, `$1` placeholders through `unsafe`, array results with
command/count metadata, no cursor API used by Kwiva. PGlite: embedded
single-connection Postgres with Kysely's first-party dialect, transactions and
savepoints.

Lesson: use each engine's native lifecycle. Do not force PGlite through a pool or
Bun SQL through a single-connection assumption.

## Final comparison questions

- **From Eloquent:** conventions, scopes, instance ergonomics, eager loading,
  mass assignment.
- **From Kysely:** delegate compilation and schema; keep builders immutable;
  keep the dialect boundary.
- **From Drizzle:** SQL transparency and an explicit raw escape hatch.
- **From MikroORM:** lifecycle/change-tracking discipline; not the unit of work.
- **From Prisma:** cohesive DX; not codegen.
- **Avoid:** a second query engine, generated clients, identity maps without a
  need, global mutable registries, ORM-level SQL string building.
- **Justified runtime cost:** hydration into model instances, hooks, eager
  loading batching, dirty tracking, REST schema generation.
- **Keep in Kysely/raw SQL:** CTEs, window functions, JSON operators, advanced
  DDL, vendor-specific features.
- **Eloquent-like API without duplicating Kysely:** the model layer emits
  Kysely expressions through the grammar; it never generates SQL text.
- **Preserve Bun-native execution:** keep the thin Bun SQL driver, forward all
  pool options, implement savepoints and cancellation, avoid Node shims.
- **PGlite:** independent first-party dialect, app-owned instance, single
  connection semantics, same grammar/migrations.

## Verdict

Kwiva's chosen position (Eloquent-shaped ORM over Kysely compilation with
Postgres-only drivers) is coherent and differentiated. The comparison supports
**retaining the architecture and hardening the implementation**, not switching
paradigms.
