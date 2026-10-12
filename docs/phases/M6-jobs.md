# M6 — Jobs

**Goal:** `@kwiva/jobs` package: `defineJob`, `defineTask`, queue, scheduler.

**Depends on:** M2 (data), M3 (http).
**Enables:** M8 (CLI commands, example app).

---

## Skills to load

| Skill                             | When                                  |
| --------------------------------- | ------------------------------------- |
| `clean-architecture`              | All batches — engine seal             |
| `error-handling-patterns`         | Batch 6.1 — retry/backoff             |
| `workflow-orchestration-patterns` | Batch 6.1 — saga patterns (reference) |
| `typescript-advanced-types`       | Batch 6.2 — task type inference       |
| `verification-before-completion`  | M6 gate — final verification          |

---

## Batch 6.1 — defineJob + queue engine

**Skills:** `error-handling-patterns`

**Description:** Implement `defineJob` for background work with retries,
backoff, and worker dispatch. Convention-based naming: const name IS the
identity — no string name argument. Const names must end with `Job` suffix.

### Checklist

- [x] Create `packages/jobs/src/define-job.ts`
- [x] `defineJob(options)`:
  ```ts
  const SendEmailJob = defineJob({
    input: sendEmailInput,
    retry: { attempts: 3, backoff: 'exponential' },
    handler: async (input) => { ... },
  })
  ```
  - No string name argument — const reference is the identity
  - Const names must end with `Job` suffix
  - (Superset shipped: `tries`/`backoff`/`backoffMs`+`baseMs`/`maxBackoffMs`/
    `jitter`/`timeoutMs`/`queue`/`middleware`/`onSuccess`/`onFailure`;
    `retry.attempts` spelling from this spec maps to `tries`.)
- [x] `dispatch(job, input)` — enqueue a job (+ `delayMs`/`runAt`/`queue` opts)
- [x] Worker: poll queue, execute job, handle retries
- [x] Queue engine interface (pluggable: in-memory, Redis, etc.)
- [x] Export `defineJob`, `dispatch`

### Documentation

- `docs/framework/07-feature-catalog.md#definejob` — defineJob signature
- `docs/framework/06-package-map.md` — @kwiva/jobs surface

### Commit

```
feat(jobs): implement defineJob with queue engine
```

---

## Batch 6.2 — defineTask + scheduler

**Skills:** `workflow-orchestration-patterns` (reference)

**Description:** Implement `defineTask` for scheduled and console tasks.
This was previously a separate `@kwiva/tasks` package, now absorbed into
`@kwiva/jobs`. Convention-based naming: const name IS the identity — no string
name argument. Const names must end with `Task` suffix.

### Checklist

- [x] Create `packages/jobs/src/define-task.ts`
- [x] `defineTask(options)`:
  ```ts
  const CleanupTask = defineTask({
    schedule: '0 2 * * *',  // cron expression
    handler: async () => { ... },
  })
  ```
  - No string name argument — const reference is the identity
  - Const names must end with `Task` suffix
- [x] Scheduler: evaluate cron, dispatch on schedule
- [x] CLI wiring: `kwiva task <name>` — DEFERRED to M8 (noted in code + catalog)
- [x] Export `defineTask`

### Documentation

- `docs/framework/07-feature-catalog.md#deftask` — defineTask signature
- `docs/framework/06-package-map.md` — @kwiva/jobs surface

### Commit

```
feat(jobs): implement defineTask with scheduler
```

---

## Batch 6.3 — Package exports + config integration

**Skills:** `clean-architecture`

**Description:** Finalize exports, add jobs config schema, verify gates.

### Checklist

- [x] Export from `packages/jobs/src/index.ts`: `defineJob`, `defineTask`, `dispatch`
      (+ `dispatchSync`/`dispatchChain`/`dispatchBatch`, `startWorker`,
      `startScheduler`, `runTask`, `fakeQueue`, cron/config/failure helpers + types)
- [x] Config schema: queue driver, scheduler settings
- [x] Verify engine-seal test passes
- [x] Verify graph gate passes

### Documentation

- `docs/framework/06-package-map.md` — @kwiva/jobs surface

### Commit

```
feat(jobs): finalize package exports and config integration
```

---

## M6 gate

```bash
cd packages/jobs
bun run typecheck
bun test
cd ../..
bun test test/functionality/
```

Create changeset: `@kwiva/jobs` — minor bump — "Background jobs and scheduled tasks with queue engine."

### What DONE looks like

- `packages/jobs/src/define-job.ts` exports `defineJob`, `dispatch`
- `packages/jobs/src/define-task.ts` exports `defineTask`
- Config schema integrated with `@kwiva/core`
- All type-check and pass tests
- Engine-seal and graph gates pass
- Changeset created
