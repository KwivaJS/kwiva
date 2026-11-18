---
"@kwiva/testing": minor
---

Introduce `@kwiva/testing`: `withApp` boots the real app in-process with a
fresh-PGLite-per-test lifecycle (opt out with `db: false`),
`createTestClient` configures the one client singleton over an in-process
transport, and `@kwiva/testing/boot`'s `bootAppFromRoot` is the shared boot
seam (ADR-0024). Re-exports data's `defineFactory`/test helpers and the
jobs/events fakes. No new engine dependencies.
