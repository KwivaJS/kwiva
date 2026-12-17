# ADR-OR-004 — Implement the complete Kysely Driver contract for Bun SQL

## Context

`dialect/bun-sql.ts` vendors a Kysely dialect over Bun SQL. The audit verified:
no savepoint methods, no COMMIT-tag inspection, pool options dropped when a URL
is configured, fake streaming, no cancellation, and zero tests against real
Postgres. Kysely's own Postgres driver implements all of these.

## Problem

How should Kwiva integrate Bun SQL so it preserves native advantages and
satisfies Kysely's driver semantics?

## Requirements

- Correct connections, transactions, savepoints.
- Native Bun pool.
- Bun-native execution (no pg/postgres.js shim).
- Testable against real Postgres.
- No unnecessary abstraction.

## Alternatives

1. **Use `kysely-bun-sql`.** Rejected: its peer range excludes Kysely 0.29
   (per ADR-0010), and the engine boundary must stay ours.
2. **Use a Node driver (`pg`) under Kysely.** Rejected: loses Bun-native pooling.
3. **Keep the vendored dialect and complete it (chosen).** Thin driver over
   Bun's pool, full Kysely contract.

## Decision

Keep the vendored dialect and implement the complete `Driver` contract:

- `savepoint`, `rollbackToSavepoint`, `releaseSavepoint` via
  `compileQuery(parseSavepointCommand(...), createQueryId())`.
- Return the `command` tag from `executeQuery`; `commitTransaction` throws
  `AbortedTransactionError` when the tag is `ROLLBACK`.
- Forward every pool option with URL configs; map `connectionTimeout`.
- Honor connection discard on failed rollback; do not close caller-injected
  clients.
- Implement cancellation (`cancelQuery`/`killSession`) if Bun exposes the
  backend PID or a cancel API; otherwise document the limitation.
- Implement streaming via Bun's cursor API if available; otherwise document
  that `streamQuery` materializes.
- Add a real-Postgres CI lane.

## Rationale

Kysely's driver contract is the correct boundary: the ORM should not care
which engine executes SQL. Bun SQL already provides the pool and protocol; the
missing pieces are glue, not architecture.

## Trade-offs

- Maintained vendored code must track Kysely interface changes.
- Real-Postgres CI adds infrastructure.
- Some Bun limitations (cancel/stream) may be documented rather than solved.

## Consequences

- Nested transactions work on the production driver.
- Aborted transactions cannot be reported as committed.
- Pool tuning becomes effective.
- The driver gains test coverage equivalent to PGlite.

## Migration implications

None for app code. Behavior changes: a nested transaction that previously threw
now works; a commit after an error now throws instead of silently succeeding.
