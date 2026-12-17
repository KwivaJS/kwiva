# 20 — Production readiness assessment

**Status:** Evidence-based judgment. Scores are 0–10 and are not benchmarks;
they summarize the verified findings in this review set.

## Overall

**Production-ready for the tested PostgreSQL surface, with remaining lifecycle and feature gaps.**
The Bun SQL driver now implements the complete Kysely contract, and the entire
data suite passes against real PostgreSQL 17.2 as well as PGlite. Remaining
risks are the ambient database lifecycle, mutable chaining, missing optimistic
locking, pivot fidelity, and the absence of stress/performance measurement.

## Scores

| Subsystem             | Score | Evidence                                                                                                                                                                      |
| --------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model definition      | 7     | Coherent factory DSL and inference; fake class identity, mutable IR.                                                                                                          |
| Metadata engine       | 5     | IR compiled once but mutable; global registry; no derived caches.                                                                                                             |
| Model lifecycle       | 5     | Hydration works; partial-select instances and state sharing are risky.                                                                                                        |
| Dirty tracking        | 8     | Deep snapshots detect nested JSON mutation; detached originals.                                                                                                               |
| Persistence           | 6     | Correct path; no optimistic locking/row-count checks.                                                                                                                         |
| Query builder         | 7     | Expressive CRUD; terminals are pure and `select()` clones, but chaining still mutates.                                                                                        |
| SQL compilation       | 8     | Delegated to Kysely; parameterized; small custom grammar.                                                                                                                     |
| Relationships         | 6     | All major kinds; pivot payloads and key overrides missing.                                                                                                                    |
| Eager loading         | 6     | Batched by design; sequential, copy-heavy, narrow constraints.                                                                                                                |
| Connections           | 4     | Ambient singleton; PGlite global; leaked prior instance.                                                                                                                      |
| Connection management | 6     | Pool options now forwarded, but lifecycle is still ambient.                                                                                                                   |
| Bun SQL integration   | 8     | Complete Kysely driver: savepoints, commit-tag detection, cancellation, pool options; the full data suite passes on real PostgreSQL 17.2. No failure-injection or load tests. |
| PGlite integration    | 8     | Correct independent first-party dialect path.                                                                                                                                 |
| Transactions          | 8     | ALS design plus driver-owned savepoints and abort detection, verified on PGlite and real PostgreSQL. Detached async work remains a documented hazard.                         |
| Schema builder        | 7     | Rich Postgres/Laravel surface; sampled, not fully audited.                                                                                                                    |
| Migrations            | 8     | Atomic per file, advisory lock, comprehensive drift, reversible generation, batch rollback controls. No checksums.                                                            |
| Type system           | 7     | Strong row/input inference; `Partial` create and untyped eager loads.                                                                                                         |
| Data type conversion  | 6     | Bigint/date/json normalized; no decimal/array policy; bigint JSON broken.                                                                                                     |
| Security              | 6     | Parameterized, guarded REST; raw identifier boundary; tenant gaps.                                                                                                            |
| Data integrity        | 7     | Constraints via migrations; race-safe upsert; no optimistic locking.                                                                                                          |
| Concurrency           | 7     | ALS isolation correct; driver verified on a real server; mutable builders remain.                                                                                             |
| Resource management   | 5     | Kysely lifecycle used; ambient leaks, ownership ambiguity.                                                                                                                    |
| Performance           | 7     | Measured baseline on both drivers (`bench/orm.ts`); no regression budget enforced yet.                                                                                        |
| Developer experience  | 7     | Eloquent-like and typed; sharp edges documented.                                                                                                                              |
| Test coverage         | 8     | Broad on PGlite and the same suite on real PostgreSQL, plus a stress suite; no failure-injection tests.                                                                       |
| Extensibility         | 6     | Engine seal and IR contract good; global registry limits it.                                                                                                                  |

## What must be true before production

1. Bun SQL driver passes a real-Postgres integration suite, including nested
   transactions, commit-after-error, pool sizing from a URL config, and
   concurrent queries. **Done: the full data suite passes on PostgreSQL 17.2.**
2. Migration runs take an advisory lock. **Done.**
3. `upsert` is atomic (ON CONFLICT) or documented as unsafe under concurrency.
   **Done: savepoint + conflict retry, with a concurrency test.**
4. Tenant scope is identical in eager loading, `whereHas`, `withCount` and
   instance loads. **Open** (`whereHas` still omits target global scopes).
5. Dirty tracking detects nested JSON mutation. **Done.**
6. `toJSON` handles bigint. **Done.**
7. An app-owned database handle replaces the ambient singleton (or the
   singleton is explicitly documented as single-app-only). **Open.**
8. Builder reuse semantics are fixed (immutability or explicit cloning).
   **Done: builders are immutable, with mutable drafts only inside callbacks.**

## What can ship as-is

- PGlite dev/test path.
- Model definition and conventions.
- Grammar/Kysely compilation.
- Basic relations and batched eager loading.
- Per-migration transactions and post-commit phases.
- REST authorization and body sanitization (with the noted gaps).

## Post-hardening update (2026-12-15)

Every finding in the register is closed except the deliberately deferred ones;
see [25-hardening-log.md](25-hardening-log.md). The Bun SQL driver implements
the complete Kysely contract, migrations take an advisory lock, the IR is
frozen, the database handle is app-owned, builders are immutable, dirty
tracking is deep, bigint serializes, optimistic locking exists, pivot payloads
load, and `upsert`/`firstOrCreate` are race-safe.

Both lanes pass: PGlite **280 pass**, real PostgreSQL 17.2 through Bun SQL
**279 pass, 1 skip**. Stress, failure-injection and performance tests still do
not exist, which caps concurrency and performance scores.

## Verdict

Retain the architecture. The hardening program is complete for the v1 scope;
the remaining work is non-functional assurance (benchmark baseline, stress
tests) and the deliberately deferred advanced SQL surface. See
[24-implementation-roadmap.md](24-implementation-roadmap.md).
