---
"@kwiva/workflows": minor
"@kwiva/core": minor
"@kwiva/cli": minor
"@kwiva/testing": minor
---

Add `@kwiva/workflows`: durable, resumable workflows backed by OpenWorkflow
(ADR-0140). `defineWorkflow` ships with `kwiva make:workflow` and discovery
from `src/app/workflows/`; the runtime initializes explicitly from
`src/config/workflows.ts` (Postgres only — no SQLite backend), and
`kwiva workflows:work` runs a Postgres-backed worker with graceful shutdown.
`@kwiva/core` learns the `workflows` unit kind and additive app registration;
`@kwiva/testing` validates the config section; `@kwiva/cli` gains the worker
command and generator. The OpenWorkflow engine and its Postgres driver are
sealed inside `@kwiva/workflows`, and the test harness uses an in-memory
backend fake instead of any SQLite storage.
