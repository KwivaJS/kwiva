# Wave 4 specification

> Jobs runtime · migration diff · one UI SSR pipeline · client scoping.
> Owners: J4 → `packages/jobs/src/**` + `packages/jobs-pg-boss/src/**`,
> M4 → `packages/data/src/migrations/**`, U4 → `packages/ui/src/**`,
> L4 → `packages/client/src/**`. Same hard rules as Wave 1. Gate: full `bun run ci`.

## Agent J4 — jobs runtime

Goal: one durable, instance-owned background runtime.

1. The queue engine contract becomes **async** natively: `enqueue`, `lease`,
   `ack`, `fail`, `due`, `size`, `clear` (no sync contract with async hidden).
2. Worker uses leases + heartbeats; a crashed worker's lease expires and the job is
   redelivered. Record attempts in the job record.
3. Runtime is instance-owned (`createJobRuntime`); process-global default engine and
   registries are deprecated or removed inside the package.
4. One retry policy from `@kwivajs/core` (`retryDelay`), not a local backoff.
5. Failed registry and outbox are driver interfaces (database-backed in pg-boss),
   not in-memory arrays.
6. pg-boss adapter implements the async contract directly: no local mirror, no deep
   `pg-boss/dist/...` import.
7. Tests: memory engine, lease expiry/redelivery with fake time, retry policy,
   two runtimes isolated, pg-boss adapter against PGlite if supported.

Own both `jobs` and `jobs-pg-boss` (they are one runtime). Do not edit other packages.

## Agent M4 — migration diff

Goal: generation that is a real diff and rollback that is safe.

1. `migrateGenerate` diffs models against the live schema: add/drop columns, type
   changes, indexes, foreign keys, enum drift, search vector/index, pivot tables.
2. Generated migration names are unique (timestamp or sequence), never a constant.
3. `migrateDown` is all-or-nothing per batch: verify every `down` exists before
   executing any.
4. Generated migrations include a `down` (or are explicitly marked irreversible).
5. Tests: generate against a DB, apply twice safely, detect a dropped column, rollback.
6. Do not redesign the DSL or the runner ledger; extend them.

Own `packages/data/src/migrations/**` only.

## Agent U4 — one UI SSR pipeline

1. Collapse `renderPage` and `renderRoute` into one pipeline; remove the legacy entry
   or make it a deprecated alias of the single path.
2. Staged headers (set-cookie) must be applied to successful document responses.
3. Layout head merging considers only matched layouts.
4. Fix or remove the dead `notFound` route node; fix island hydration counting.
5. Tests for each fix (headers on success, head from matched layouts, 404 path, islands).

Own `packages/ui/src/**` only.

## Agent L4 — client scoping

1. Instance-scoped client (`createClient`) with the singleton as a deprecated facade.
2. WebSocket: configured reconnect policy survives direct `connectRoute` calls;
   remove dead header options; stable effect dependencies without key-order churn.
3. `useForm` does not double-normalize errors.
4. Tests: two clients isolated, reconnect policy, form error mapping.

Own `packages/client/src/**` only.

## Integrator

Archive-diff ownership audit, cross-package fixes, full CI, benchmark (no HTTP change
expected), `wave-4-report.md`.
