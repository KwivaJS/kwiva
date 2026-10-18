# @kwiva/jobs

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
