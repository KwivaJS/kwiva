# Kwiva ORM and Data Engine Review

Source-grounded review of `@kwivajs/data` and its database engine
(Kysely + PGlite + Bun SQL), conducted against the repository at
`kwivajs` on 2026-12-10.

## How to read this set

| Tag                | Meaning                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| **Verified**       | Established by reading source code or installed dependency source.                                |
| **Measured**       | Produced by executing something. This review ran no benchmarks; there are none in the repository. |
| **Intended**       | Stated by ADR/docs, not proven by code.                                                           |
| **Interpretation** | The reviewer's judgment from the evidence.                                                        |
| **Recommendation** | Proposed change; not implemented by this review.                                                  |
| **Unverified**     | Could not be checked with the evidence available.                                                 |

Nothing in this review was implemented. No production source, manifest, or
public API was modified.

## Scope

Inspected in depth: `packages/data/src` (149 TypeScript files) covering
dialect, runtime, model, query, relations, migrations (sampled ops), REST and
seeders; `packages/core` model IR types and transaction scope; installed
Kysely 0.29.9 internals; Bun SQL type definitions; `docs/framework/10-database.md`;
ADR-0003/ADR-0010; `engineering/v1-readiness/15-orm-and-database.md`.

Not covered deeply: the full migration op catalogue, REST query parsing,
search internals, PGlite's own source, and source-level inspection of Eloquent,
Drizzle, MikroORM or Prisma (comparisons use established knowledge of those
systems, not vendored source).

## Documents

| #   | Document                                                                             |
| --- | ------------------------------------------------------------------------------------ |
| 00  | [Repository and package inventory](00-repository-and-package-inventory.md)           |
| 01  | [Dependency source audit](01-dependency-source-audit.md)                             |
| 02  | [Data engine execution trace](02-data-engine-execution-trace.md)                     |
| 03  | [Model definition and metadata](03-model-definition-and-metadata.md)                 |
| 04  | [Model instance and persistence](04-model-instance-and-persistence.md)               |
| 05  | [Query builder and SQL compilation](05-query-builder-and-sql-compilation.md)         |
| 06  | [Relations and eager loading](06-relations-and-eager-loading.md)                     |
| 07  | [Connections and connection management](07-connections-and-connection-management.md) |
| 08  | [Dialects, drivers and adapters](08-dialects-drivers-and-adapters.md)                |
| 09  | [Transactions and consistency](09-transactions-and-consistency.md)                   |
| 10  | [Schema and migrations](10-schema-and-migrations.md)                                 |
| 11  | [Types, casting and serialization](11-types-casting-and-serialization.md)            |
| 12  | [Advanced data access](12-advanced-data-access.md)                                   |
| 13  | [Types and developer experience](13-types-and-developer-experience.md)               |
| 14  | [Security and data integrity](14-security-and-data-integrity.md)                     |
| 15  | [Concurrency and resource management](15-concurrency-and-resource-management.md)     |
| 16  | [Performance baseline](16-performance-baseline.md)                                   |
| 17  | [ORM architecture comparison](17-orm-architecture-comparison.md)                     |
| 18  | [Testing and reliability](18-testing-and-reliability.md)                             |
| 19  | [Greenfield architecture](19-greenfield-architecture.md)                             |
| 20  | [Production readiness](20-production-readiness.md)                                   |
| 21  | [Findings register](21-findings-register.md)                                         |
| 22  | [Target architecture](22-target-architecture.md)                                     |
| 23  | [Public API proposal](23-public-api-proposal.md)                                     |
| 24  | [Implementation roadmap](24-implementation-roadmap.md)                               |
| 25  | [Hardening log](25-hardening-log.md)                                                 |

Architecture decision records: [adr/](adr/) —
[ADR-OR-001 Active Record over Kysely](adr/ADR-OR-001-active-record-over-kysely.md),
[ADR-OR-002 Immutable IR](adr/ADR-OR-002-immutable-ir-runtime-metadata.md),
[ADR-OR-003 Immutable builders](adr/ADR-OR-003-immutable-query-builders.md),
[ADR-OR-004 Complete Bun SQL driver](adr/ADR-OR-004-bun-sql-complete-driver.md),
[ADR-OR-005 App-owned database](adr/ADR-OR-005-app-owned-database.md),
[ADR-OR-006 Transaction model](adr/ADR-OR-006-transaction-model.md).

## Bottom line

The architecture is credible; the production driver and transaction layer are
not production-ready. Retain the architecture, rebuild selected subsystems
(Bun SQL driver, transaction completion, builder state model, metadata
caching), and add a real-Postgres test lane. No greenfield rewrite is
justified. See [20-production-readiness.md](20-production-readiness.md) and
[21-findings-register.md](21-findings-register.md).
