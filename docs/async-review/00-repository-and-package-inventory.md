# 00 — Repository and Package Inventory

Status: Phase 0 output. Written from source inspection on 2026-12-10, Kwiva repo
at `C:\Users\MartinsDevSpace\Desktop\projects\2026\10\kwivajs`.

## 1. Repository shape

- Bun workspace (`bun@1.4.0`), TypeScript strict, package manager Bun.
- Workspaces: `packages/*`, `examples/*`.
- Gates: `bun run ci` = typecheck → per-package tests → build → functionality
  suite (`test/functionality/`, run via `bun test ... --path-ignore-patterns="archive"`).
- Functionality gates include engine-import seals, package-graph acyclicity,
  barrel-surface snapshot, size budgets and folder conventions (AGENTS.md).

## 2. Packages relevant to this audit

| Package                 | Version   | Purpose                                                                                             | Runtime deps                                              |
| ----------------------- | --------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `@kwivajs/core`         | workspace | Context (ALS), auth context, transaction context, after-response, logger, validation, unit registry | `evlog`, `keyv`, `@keyv/sqlite`, `@standard-schema/utils` |
| `@kwivajs/events`       | 1.0.0     | Event contracts, in-process bus, listeners, subscribers, fakes                                      | `@kwivajs/core`                                           |
| `@kwivajs/jobs`         | 1.0.0     | Job/task definitions, queue engine, worker, scheduler, outbox, chains/batches, failed registry      | `@kwivajs/core`, `croner@11.1.0`                          |
| `@kwivajs/jobs-pg-boss` | 0.1.0     | Opt-in durable queue adapter                                                                        | `@kwivajs/jobs`, `pg-boss@12.41.0`                        |
| `@kwivajs/workflows`    | 1.0.0     | Durable workflow wrapper                                                                            | `@kwivajs/core`, `openworkflow@0.12.0`, `postgres@^4.3.0` |
| `@kwivajs/data`         | workspace | SQL engine, transactions, migrations                                                                | `@electric-sql/pglite`, `kysely`, `pluralize`             |
| `@kwivajs/http`         | workspace | HTTP server, realtime/websocket event bridge                                                        | `elysia`, `valibot`, `@kwivajs/data`, `@kwivajs/events`   |
| `@kwivajs/cli`          | workspace | App bootstrap, commands, workflow worker command                                                    | depends on all framework packages                         |
| `@kwivajs/testing`      | workspace | Boot/reset harness for app tests                                                                    | depends on all framework packages                         |

## 3. Dependency graph (audit-relevant subset)

```mermaid
graph TD
  core["@kwivajs/core"]
  events["@kwivajs/events"]
  jobs["@kwivajs/jobs"]
  pgboss["@kwivajs/jobs-pg-boss"]
  workflows["@kwivajs/workflows"]
  data["@kwivajs/data"]
  http["@kwivajs/http"]
  cli["@kwivajs/cli"]
  testing["@kwivajs/testing"]

  events --> core
  jobs --> core
  workflows --> core
  data --> core
  http --> core
  http --> data
  http --> events
  pgboss --> jobs
  cli --> events
  cli --> jobs
  cli --> workflows
  testing --> events
  testing --> jobs
  testing --> workflows

  events -. "injected at host: listener queue driver" .-> jobs
  jobs -. "outbox relay target" .-> pgboss
  workflows -. "steps may call dispatch()" .-> jobs
```

No `@kwivajs/*` cycle exists in this subset. The events→jobs and workflows→jobs
links are runtime/deferred, not package dependencies.

## 4. Package profiles

### 4.1 `@kwivajs/events`

- Public API: `defineEvent`, `createEventBus`, `defineListener`,
  `defineSubscriber`/`onEvent`, helpers (`emit`, `listen`, `defer`, …), fakes,
  config validation, bus installation/mounting.
- Internal responsibilities: per-event subscriber registry, fan-out/first-response
  dispatch, listener mounting, pattern matching, after-response deferral.
- Dependencies: `@kwivajs/core` only.
- Consumers: `@kwivajs/http` (realtime bridge), `@kwivajs/cli`, `@kwivajs/testing`,
  apps.
- Entry points: package barrel `src/index.ts`; host wiring
  `installEventBus()` / `mountEventUnits()`.
- Persistence: **none**. No event store, no outbox, no broker client.
- Architectural coupling: global mutable bus, config, listener queue driver and
  transaction hook; event identity is the module-level const object.

### 4.2 `@kwivajs/jobs`

- Public API: `defineJob`, `defineTask`, `dispatch`, `dispatchAfterResponse`,
  `dispatchSync`, `dispatchChain`, `dispatchBatch`, `startWorker`,
  `startScheduler`, outbox (`enqueueOutbox`/`drainOutbox`), unique keys,
  middleware (`throttle`, `withoutOverlap`, `skipIfBatchCancelled`), failed-job
  registry, job events, metrics, fakes, `createJobRuntime`.
- Internal responsibilities: synchronous `QueueEngine` contract, in-memory
  engine, durable engine extension, worker poll/execute/settle loop, retry
  computation, cron parsing, AES-GCM input encryption.
- Dependencies: `@kwivajs/core`, `croner`.
- Consumers: `@kwivajs/jobs-pg-boss`, `@kwivajs/cli`, `@kwivajs/testing`,
  `@kwivajs/panel`, apps, and `@kwivajs/events` through an injected driver.
- Entry points: barrel; worker/scheduler are explicit.
- Persistence: memory by default; pg-boss optional; outbox store pluggable but
  memory-only implementation shipped.
- Architectural coupling: process-global default engine, cipher, outbox store,
  connection priorities, failed registry, unique keys, throttle/overlap maps,
  batch records and worker stats.

### 4.3 `@kwivajs/jobs-pg-boss`

- Public API: `createPgBossQueue`, `installPgBossQueue`, types.
- Internal responsibilities: pg-boss client lifecycle, local mirror of pending
  jobs, envelope codec (`jobKey` → registered job definition), lease/complete/
  retry/fail mapping.
- Dependencies: `@kwivajs/jobs`, `pg-boss`.
- Consumers: apps (`examples/helpdesk-app/bootstrap/app.ts`).
- Persistence: Postgres/PGLite through pg-boss.
- Architectural coupling: requires a job registry to decode envelopes; the
  mirror is process-local and must be hydrated.

### 4.4 `@kwivajs/workflows`

- Public API: `defineWorkflow`, `initWorkflows`, `getWorkflowsClient`,
  `registerWorkflows`, `startWorker`, `sendWorkflowSignal`,
  `cancelWorkflowRun`, `rerunWorkflowRun`, config validation, testing fake.
- Internal responsibilities: engine sealing, spec adaptation, backend creation
  (Postgres or PGLite), worker lifecycle, runtime singleton (ALS-scoped in
  tests).
- Dependencies: `@kwivajs/core`, `openworkflow`, optional `postgres`.
- Consumers: `@kwivajs/cli`, `@kwivajs/testing`, apps.
- Persistence: OpenWorkflow-owned tables in Postgres/PGLite.
- Architectural coupling: engine internals mirrored for the PGLite backend;
  process-global runtime; no event bridge.

## 5. Execution entry points discovered in the framework

- Event bus install: `packages/testing/src/boot/config-sections.ts`; apps via
  `defineApp({ events })` and kernel config.
- Workflow init: `packages/testing/src/boot/runtimes.ts`; production through
  `kwiva workflows:work` (`packages/cli/src/commands/workflows.ts`).
- Job engine install: `examples/helpdesk-app/bootstrap/app.ts` installs pg-boss;
  otherwise the memory engine is the default.
- Worker/scheduler start: explicit calls only; no import-time startup found.

## 6. Known limitations recorded at inventory time

1. `@kwivajs/events` has no durable delivery, no event metadata, no versioning
   and no event outbox (details in docs 03–05).
2. `@kwivajs/jobs` is memory-first; the durable path is an optional mirror whose
   acquisition is not driven by the worker (doc 07–08).
3. `@kwivajs/workflows` durability is real but wholly delegated to OpenWorkflow,
   with no event integration and PGLite internals mirrored (doc 11–12).
4. Multi-tenancy and trace metadata are absent from all three execution
   contexts (doc 15).
5. All suites currently pass: events 66, jobs 154, workflows 15, pg-boss 14
   tests (run 2026-12-10).
