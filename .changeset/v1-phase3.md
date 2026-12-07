---
"@kwiva/core": minor
"@kwiva/http": minor
"@kwiva/testing": minor
"@kwiva/cli": minor
---

Phase 3 v1 readiness: documented DI contract (boot singletons, named overrides,
per-request resolvers), generated public API reference, non-empty unit seams,
`QueryValues` typing and `ctx.html`, a runnable `kwiva new` scaffold with
`startApp`, global `-h`, real generated-construct smoke tests, and `withApp`
HTTP helpers with a nested-reuse option.

`ctx.query` now admits `string | string[]`; strict consumers that assumed a
single string must narrow. The pinned Elysia beta still collapses repeated keys
to the last value.
