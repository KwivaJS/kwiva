# @kwiva/jobs

## 0.2.0

### Minor Changes

- 511f51f: R2b Wave 2: identity, deferred work, and event plumbing.

  `@kwiva/auth` adds signed single-use tokens, password reset, email
  verification, magic links, TOTP two-factor with recovery codes, API tokens,
  PKCE OAuth clients, and password confirmation. `@kwiva/core` adds the
  after-response scope (`afterResponse` / `runWithAfterResponse`) used by
  queued work. `@kwiva/http` opens that scope around every handler.
  `@kwiva/jobs` adds payload encryption (AES-256-GCM), `dispatchAfterResponse`,
  and a transactional outbox (`enqueueOutbox` / `drainOutbox`). `@kwiva/events`
  honors `queued` events/listeners with retries and adds `defineSubscriber`.
  `@kwiva/data` emits model lifecycle events through `onModelEvent`.

### Patch Changes

- 511f51f: R1: reorganize the flat source into domain folders (`job/`, `queue/`,
  `worker/`, `schedule/`, `batch/`, `failed/`, `middleware/`, `events/`,
  `config/`, `testing/`) and remove the unused `@kwiva/data` dependency. Public
  barrel unchanged.
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
  - @kwiva/core@0.2.0

## 0.1.0

### Minor Changes

- 41a7bcb: Job middleware, unique jobs, batches with cancellation, afterCommit, worker limits, failed retry, lifecycle events, metrics, timezone-aware scheduling.
- 711ad16: Background jobs and scheduled tasks with queue engine.

### Patch Changes

- f6dd386: Loosen the job `input` schema seam to `validate(value: unknown): unknown` (the
  same structural `StandardSchema` contract `@kwiva/http` uses). Real schemas
  pin their own result unions — valibot's `StandardIssue.path` is wider than the
  shape-only `StandardIssue` — so the previous signature made them unassignable.
  `validateJobInput` narrows the result and still raises `ValidationError`.
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [6404c55]
- Updated dependencies [6404c55]
  - @kwiva/core@0.1.1
  - @kwiva/data@0.1.1

## 0.0.1

### Patch Changes

- Updated dependencies [eb99db8]
- Updated dependencies [5c60662]
  - @kwiva/core@0.1.0
  - @kwiva/data@0.1.0
