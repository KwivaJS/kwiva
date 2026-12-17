---
title: ADR-0003 — MikroORM as the data engine
status: Superseded by ADR-0010 (2026-09-27)
date: 2026-09-19
scope: @kwivajs/data
---

> **Superseded.** Replaced by `ADR-0010-kysely-pglite-bunsql.md` before any
> implementation began (M2). Kept as the historical record of the original
> engine decision; the engine, driver map, and adapter design it describes are
> no longer authoritative.

# ADR-0003 — MikroORM as the data engine

## Context

Kwiva apps persist models with relations, transactions, and migrations, and
they need generated artifacts (repositories, migration files, seed factories)
that stay in sync with the model definitions. Application code must express
persistence through the framework's model DSL and stay independent of the
underlying ORM, so schema changes, driver selection, and upgrade paths remain
contained.

## Decision

`@kwivajs/data` is the persistence wrapper and is built on **MikroORM** as the
ORM core: entity mapping, repositories, the query builder, transaction
boundaries, and schema synchronization against the supported driver map
(SQLite, PostgreSQL, and MySQL-family drivers). `@kwivajs/data` exposes the model
DSL — `defineModel` with `f.id()`/`f.string()` and the `.optional()`,
`.default()`, and `.unique()` chain helpers — plus `defineMigration` and
`defineSeeder`, and provides generated repositories for each model. Physical
migration files are produced from model definitions and applied through the
`kwiva` CLI. MikroORM is imported only inside `@kwivajs/data`.

## Rationale

- The model DSL reads like plain TypeScript while compiling to a full ORM
  mapping, so schema, types, and persistence agree from the start.
- Relations, cascades, and transactions are first-class in the DSL, matching how
  apps actually model data.
- Sealing the ORM behind the wrapper keeps driver and engine mechanics out of
  app code and out of the framework's HTTP surface.

## Consequences

- Database intent lives in `defineModel`; migration and seed artifacts are
  generated and drifted-checked by the CLI rather than hand-maintained.
- Repository calls (`model.findAll`, relations) are typed from the model.
- Driver-specific behavior and configuration are owned by `@kwivajs/data`;
  apps pick a driver in config, not in code.
