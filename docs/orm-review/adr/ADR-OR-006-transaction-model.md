# ADR-OR-006 — Transaction model: ALS scope with driver-owned savepoints

## Context

`runtime/transaction.ts` implements nested transactions with
`AsyncLocalStorage` and Kysely controlled transactions. Commit/rollback
callbacks live in `@kwivajs/core`. The audit verified nested transactions work on
PGlite but throw on Bun SQL because the Bun driver lacks savepoint methods, and
an aborted transaction can be reported as committed.

## Problem

How should Kwiva expose transactions that compose across services, hooks and
model saves, with correct commit/rollback semantics on both drivers?

## Requirements

- Compose safely (nested calls).
- One connection per transaction.
- Real savepoints where supported.
- Commit/rollback callbacks with clear ordering.
- Correct behavior on abort, commit failure, rollback failure.
- PGlite and Bun SQL handled appropriately.

## Alternatives

1. **Manual `trx` parameter threading.** Explicit but invasive across services and model APIs.
2. **Ambient ALS transaction (current).** Composable, but requires discipline about detached async work.
3. **A transaction manager object with explicit `run` scopes.** Similar to 2 but with ownership.

## Decision

Keep alternative 2 and fix its foundations:

- Driver implements savepoints (ADR-OR-004).
- `commit()` propagates an aborted-transaction error instead of success.
- Commit callbacks flush only after a real commit; rollback callbacks after a
  real rollback.
- Nested savepoint scopes adopt callbacks into the parent on success and drop
  them on rollback.
- Add optional isolation/access-mode parameters.
- Document that detached async work can escape the ALS scope; callers must
  await inside the transaction.

## Rationale

ALS gives composability without threading a transaction handle through every
model and service signature, which matches the framework's existing service
context design. The defects are in the driver and completion handling, not the
scope model.

## Trade-offs

- Implicit ambient context can surprise; explicit `trx` is clearer but invasive.
- Savepoints add round trips for nested calls; acceptable for correctness.
- Isolation levels pass through Kysely settings; PGlite and Bun SQL both accept
  Postgres syntax.

## Consequences

- `transaction(fn)` remains the public API; `fn` may receive a typed `trx`.
- Nested `save()` inside a transaction costs SAVEPOINT/RELEASE round trips.
- Tests must cover abort, nested rollback, callback ordering, and detached work.

## Migration implications

No API break. Behavior fix: commits after an aborted statement now throw.
