# Kwiva v1.0 Readiness Assessment

> Status: **evidence-based assessment and roadmap**. No production source,
> package manifest, dependency, or runtime behavior was modified by this work.
>
> Generated: 2026-12-03 · Repo state: large uncommitted R4 working tree; all
> findings below are tied to that tree and must be re-verified after it lands.

## What this directory is

This is a **critical assessment layer** over the existing specification, not a
replacement for it. The specification remains the contract:

- [`../../docs/framework/README.md`](../../docs/framework/README.md) — docset index (ADR-0001–0025, ADR-0132–0135 on disk)
- [`../../docs/r1-r2-r3.md`](../../docs/r1-r2-r3.md) — R0/R1/R2a/R2b/R4 execution history and status
- [`../../docs/engineering-coding-standard.md`](../../docs/engineering-coding-standard.md) — 11 engineering rules
- [`../../AGENTS.md`](../../AGENTS.md) — hard contributor rules and gates

Each document here links to that baseline and adds critique, evidence, and
prioritized recommendations. Where a recommendation is described in full in one
place, other documents reference its ID rather than restating it.

## Reading order

| #   | Document                                                           | Question it answers                               |
| --- | ------------------------------------------------------------------ | ------------------------------------------------- |
| 01  | [Framework identity](01-framework-identity.md)                     | What should Kwiva fundamentally be?               |
| 02  | [Competitive analysis](02-competitive-analysis.md)                 | What do the six reference frameworks actually do? |
| 03  | [Feature comparison](03-feature-comparison.md)                     | Where does Kwiva stand on each capability?        |
| 04  | [Repository audit](04-repository-audit.md)                         | What is actually in the repository?               |
| 05  | [Package architecture](05-package-architecture.md)                 | Which package owns what, and where are the seams? |
| 06  | [Developer experience](06-developer-experience.md)                 | What does a new developer actually experience?    |
| 07  | [Public API audit](07-public-api-audit.md)                         | Which `defineX` surfaces earn their keep?         |
| 08  | [TypeScript type system](08-typescript-type-system.md)             | Is inference strong where it matters?             |
| 09  | [Runtime architecture](09-runtime-architecture.md)                 | What happens per request?                         |
| 10  | [Performance analysis](10-performance-analysis.md)                 | What was measured, and what is hypothesis?        |
| 11  | [Application architecture](11-application-architecture.md)         | Is Kwiva more than a router?                      |
| 12  | [Dependency injection](12-dependency-injection.md)                 | Does Kwiva need a container?                      |
| 13  | [Routing and middleware](13-routing-and-middleware.md)             | How does dispatch work and where is the cost?     |
| 14  | [Validation and serialization](14-validation-and-serialization.md) | How do schemas reach runtime?                     |
| 15  | [ORM and database](15-orm-and-database.md)                         | Is KwivaORM v1-shaped?                            |
| 16  | [Security and reliability](16-security-and-reliability.md)         | What breaks in production?                        |
| 17  | [CLI and tooling](17-cli-and-tooling.md)                           | Can a developer install and use the CLI?          |
| 18  | [Testing strategy](18-testing-strategy.md)                         | Can tests isolate an app without a port?          |
| 19  | [v1 feature recommendations](19-v1-feature-recommendations.md)     | Full 17-field recommendation records              |
| 20  | [Breaking API recommendations](20-breaking-api-recommendations.md) | What to change before 1.0                         |
| 21  | [Deferred features](21-deferred-features.md)                       | What to explicitly not build                      |
| 22  | [Readiness scorecard](22-v1-readiness-scorecard.md)                | Are we ready?                                     |
| 23  | [Benchmark plan](23-performance-benchmark-plan.md)                 | Reproducible measurement design and results       |
| 24  | [Implementation roadmap](24-implementation-roadmap.md)             | Dependency-aware phases to v1                     |
| 25  | [Architectural decisions](25-architectural-decisions.md)           | Adopt / adapt / reject ledger                     |

## Recommendation format and priority scale

Substantial recommendations live in [19-v1-feature-recommendations.md](19-v1-feature-recommendations.md)
and use this fixed structure:

`Recommendation · Category · Current implementation · Evidence · Problem ·
Impact on developers · Architectural implications · Reference framework
inspiration · Proposed Kwiva approach · Performance implications · Type-safety
implications · Developer experience benefits · Breaking changes ·
Implementation complexity · Priority · v1.0 requirement · Acceptance criteria`

Priorities:

- **P0** — critical before v1: correctness, security, runtime reliability, package integrity, public API correctness.
- **P1** — important before v1: DX, API consistency, architecture, type inference, lifecycle, testing, docs.
- **P2** — valuable but deferrable.
- **P3** — future exploration; includes deliberate rejections.

## Measurement caveat

The only performance numbers in this assessment were produced by the local
Kwiva-only harness in [`bench/`](bench/) using **bombardier** (installed with Go)
on a fresh Kwiva process per scenario. They are **not** framework comparisons.
The SaltyAom benchmark is used for route/metric methodology only; its published
numbers are from different hardware and are never treated as targets or parity
claims. See [23-performance-benchmark-plan.md](23-performance-benchmark-plan.md).
