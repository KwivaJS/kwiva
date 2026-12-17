# 01 — Dependency and Infrastructure Audit

Status: Phase 1 output. Versions verified from installed packages on 2026-12-10.
Claims marked **[verified]** come from installed source or package metadata;
claims marked **[not verified]** were not established at source level.

## 1. Dependency inventory

| Dependency              | Installed                        | Used by                                                             | Role                                   |
| ----------------------- | -------------------------------- | ------------------------------------------------------------------- | -------------------------------------- |
| `pg-boss`               | 12.41.0                          | `@kwivajs/jobs-pg-boss`                                             | Postgres-backed job queue              |
| `openworkflow`          | 0.12.0                           | `@kwivajs/workflows`                                                | Durable workflow engine                |
| `postgres`              | `^4.3.0` (optional peer)         | `@kwivajs/workflows`                                                | OpenWorkflow Postgres driver           |
| `@electric-sql/pglite`  | workspace dep of `@kwivajs/data` | `@kwivajs/workflows` (injected), `@kwivajs/jobs-pg-boss` (injected) | Embedded Postgres                      |
| `croner`                | 11.1.0                           | `@kwivajs/jobs`                                                     | Cron parsing/evaluation                |
| `evlog`                 | via `@kwivajs/core`              | all                                                                 | Structured logging                     |
| `keyv` / `@keyv/sqlite` | via `@kwivajs/core`              | core                                                                | Key/value + cache primitives           |
| Bun runtime             | 1.4.0                            | all                                                                 | `Bun.CryptoHasher`, Web Crypto, timers |

## 2. Per-dependency investigation

### 2.1 `pg-boss@12.41.0`

| Area              | Finding                                                                                                                                                                                                                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kwiva integration | `packages/jobs-pg-boss/src/engine.ts` wraps `PgBoss`; `mirror.ts` keeps a process-local view of pending records, boss ids and envelopes. `installPgBossQueue` sets it as the process default engine.                                                                                      |
| Internal behavior | **[verified]** pg-boss exposes `send`, `fetch`, `complete`, `fail`, `deleteJob`, queue creation and a `health` surface; it ships SQL-backed managers (`dist/manager.js`, `dist/plans.js`, `dist/attorney.js`) and a PGLite adapter (`pg-boss/dist/adapters/index.js`, imported by Kwiva). |
| Guarantees        | At-least-once delivery with locking is pg-boss's model; Kwiva currently uses `fetch` with `lockMs` only through `lease()`. The worker does not call `lease()` (doc 08).                                                                                                                   |
| Runtime cost      | One Postgres round trip per enqueue/settle; the mirror adds a second in-memory index. Envelope JSON must round-trip the job payload.                                                                                                                                                      |
| Failure behavior  | Kwiva's mirror retains enqueue rejections until the next durable operation (`mirror.ts:51-79`); a `null` send id throws. If the process dies after `send` but before the mirror is updated, the job exists in pg-boss but is invisible to the mirror until hydration.                     |
| Bun compatibility | **[verified]** runs under Bun in the test suite with a fake boss; real Postgres/PGLite integration is **[not verified]** in this audit.                                                                                                                                                   |
| Security          | Job payloads are stored in Postgres; input encryption is opt-in (`encrypted` + `JobCipher`). Envelopes include a `jobKey` pointing at code-registered definitions, not arbitrary code.                                                                                                    |
| Recommendation    | **Retain as a backend**, but stop treating it as an optional mirror: the worker must lease from it, heartbeat, and persist attempts.                                                                                                                                                      |

### 2.2 `openworkflow@0.12.0`

| Area              | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kwiva integration | Sealed in `packages/workflows/src/engine/`; `adapter.ts` imports `OpenWorkflow`, `Worker`, `BackendPostgres`; `define-workflow.ts` passes the step API through.                                                                                                                                                                                                                                                                             |
| Internal behavior | **[verified]** the installed engine has a worker execution loop with step history (`dist/worker/execution.js`, `step-history.js`), sleep signals for durable timers, per-step retry policies (`initialInterval`, `backoffCoefficient`, `maximumInterval`, `maximumAttempts`), workflow-level retry policy defaults, signal-wait contexts, leases, deadlines, Standard Schema validation (`dist/core/standard-schema.js`) and rerun support. |
| Guarantees        | Genuine durable execution: run/step state is persisted in the backend; replay skips completed steps; sleeping runs are parked, not held by a worker.                                                                                                                                                                                                                                                                                        |
| Runtime cost      | One or more backend writes per step attempt; workflow handlers replay from the beginning on each resume, so side effects must live in `step.run`.                                                                                                                                                                                                                                                                                           |
| Failure behavior  | Worker leases runs; expired leases are reclaimable. Step failures follow the step retry policy; terminal failure follows the workflow retry policy. Exact SQL-level behavior for concurrent claims was not traced in this audit **[not verified]**.                                                                                                                                                                                         |
| Bun compatibility | **[verified]** the package is plain ESM JS; it runs under Bun in Kwiva's tests with the memory backend. Real Postgres under Bun is **[not verified]**.                                                                                                                                                                                                                                                                                      |
| Security          | Workflow input/output are persisted JSON; Standard Schema validation is applied by the engine when a schema is supplied. There is no tenant isolation or payload encryption at the Kwiva layer.                                                                                                                                                                                                                                             |
| Recommendation    | **Retain for v1.** Do not re-implement durable execution. Isolate the PGLite SQL facade behind contract tests pinned to the engine version.                                                                                                                                                                                                                                                                                                 |

### 2.3 `postgres@^4.3.0`

- Used only by `@kwivajs/workflows` to connect `BackendPostgres`.
- Kwiva calls `await import("postgres")` as a preflight and then lets
  OpenWorkflow connect (`adapter.ts:102-118`).
- Failure mode: misconfiguration fails at init, not mid-run (intentional).
- Bun compatibility: Postgres.js is a Node-oriented driver; **[not verified]**
  under Bun in this audit.

### 2.4 `@electric-sql/pglite`

- Owned by `@kwivajs/data`; borrowed by workflows and pg-boss through injected
  `PGliteLike` interfaces.
- Workflows: `pglite-backend.ts` reuses OpenWorkflow's Postgres backend through
  a porsager-shaped SQL facade (`pglite-sql.ts`) and mirrors its migrations
  (`pglite-migrations.ts`). This is the highest-maintenance dependency seam in
  the audit: an OpenWorkflow upgrade can break the mirror silently.
- pg-boss: uses pg-boss's own PGLite adapter, which is the supported path.
- Recommendation: workflows **retain but pin**; add a version-pinned contract
  test suite that runs the full workflow lifecycle against PGLite.

### 2.5 `croner@11.1.0`

- Used by `packages/jobs/src/schedule/parse.ts` for 5-field cron and macros.
- Evaluation is pure; timezone handling is Kwiva's (`schedule/timezone.ts`).
- Recommendation: **retain**.

### 2.6 `@kwivajs/core` primitives

- `afterResponse`: ALS-scoped queue; outside a scope it schedules a microtask
  and swallows failures to the logger (`core/src/async/after-response.ts`).
  This is the semantic basis of `queued` events and listener-queue fallback.
- Transaction context: ALS scope with commit/rollback callbacks
  (`core/src/context/transaction-als.ts`). `@kwivajs/data` establishes it.
- Logger (`evlog`): structured logs only; no metrics or tracing.
- These are **Kwiva implementations**, not third-party guarantees.

## 3. Infrastructure integration summary

| Area              | Present                  | Durable         | Distributed           | Notes                                 |
| ----------------- | ------------------------ | --------------- | --------------------- | ------------------------------------- |
| Event bus         | Yes (in-process)         | No              | No                    | No broker client                      |
| Event persistence | No                       | No              | No                    | No event store                        |
| Job queue         | Yes (memory / pg-boss)   | Optional        | pg-boss only          | Worker acquisition is local           |
| Outbox            | Yes (job-only)           | Store-dependent | No relay              | Memory store shipped                  |
| Workflow engine   | Yes (OpenWorkflow)       | Yes             | Yes (Postgres leases) | Event bridge absent                   |
| Scheduler         | Yes (interval)           | No              | No                    | Every instance ticks                  |
| Distributed locks | No first-class primitive | —               | —                     | Overlap/unique/throttle are in-memory |
| Tracing/metrics   | Logs + counters          | No              | No                    | No OpenTelemetry bridge in Kwiva      |

## 4. Dependency limitations vs Kwiva integration defects

**Dependency limitations** (not fixable in Kwiva): OpenWorkflow owns its schema
and replay semantics; pg-boss owns its locking SQL; both are Node-oriented
libraries running under Bun's compatibility layer.

**Kwiva integration defects** (fixable here):

1. The event `afterCommit` hook is never installed, so the feature silently
   no-ops into immediate delivery (doc 05).
2. The worker never uses pg-boss `lease()`/hydration, so multi-process
   acquisition is not wired (doc 08).
3. Retries run in-process instead of being persisted by the queue backend
   (doc 09).
4. The job outbox embeds live job objects, which cannot be stored in a real
   database (doc 07).
5. The scheduler ticks on every instance with no distributed lock (doc 10).
