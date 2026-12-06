---
"@kwiva/core": patch
"@kwiva/http": patch
---

v1 Phase 2 — benchmark-gated runtime efficiency (no API change).

- `@kwiva/http`: `compilePass()` splits input sections and snapshots
  middleware/hook/resolver/authorize callbacks once per route at boot;
  `validateInput()` accepts the compiled sections through an optional argument.
  Malformed input contracts now fail at boot.
- `@kwiva/http`: request headers and cookies are parsed once per `Request` and
  shared with `prepare`/validation; `applyHeaders` mutates mutable responses
  instead of cloning.
- `@kwiva/core`: `RequestContext.response` keeps its public type but is now a
  lazy `Response` (no per-request placeholder allocation).
- Evidence: `engineering/v1-readiness/phase2-results.md` (five-run medians,
  A/B/A drift check, no parity claims).
