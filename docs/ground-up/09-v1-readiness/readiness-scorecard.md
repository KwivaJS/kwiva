# Readiness scorecard

> Independent, evidence-based assessment of the working tree against the v1
> criteria in this docset. Ratings: **Ready** · **Needs work** · **Blocker**.
> This is not a marketing score; every row cites evidence.

## Architecture

| Dimension                | Current     | Evidence                                                                                            | v1 target             |
| ------------------------ | ----------- | --------------------------------------------------------------------------------------------------- | --------------------- |
| Clear identity           | Needs work  | Identity exists in code but the two altitudes are not real (lightweight app still loads the stack). | Ready                 |
| Package architecture     | Needs work  | Acyclic and sealed (good), but `http → data/events` and `testing` as boot seam.                     | Ready                 |
| One HTTP dispatch        | **Blocker** | Dual pipeline; 1.9–2.8× slower than Bun.                                                            | ≤1.15–1.35×           |
| Dependency injection     | **Blocker** | Eager bag; no scopes/overrides (`core/src/app/kernel.ts:84-110`).                                   | Typed provider graph  |
| Module boundaries        | Needs work  | No visibility enforcement.                                                                          | Enforced              |
| Lifecycle/resources      | Needs work  | No unified owner; dispose aborts on first error.                                                    | State machine + stack |
| Multi-instance isolation | Needs work  | Process-global cache/KV/rate-limit/service names.                                                   | Two apps isolated     |
| Engine seals             | Ready       | Enforced by gate; a few public type leaks.                                                          | No leaks              |

## HTTP runtime

| Dimension            | Current     | Evidence                                                    | v1 target              |
| -------------------- | ----------- | ----------------------------------------------------------- | ---------------------- |
| Correct routing      | Needs work  | Delegated to Elysia; no 405.                                | Owned router           |
| Middleware semantics | Needs work  | Documented pre-pass, but per-step closures, no error phase. | Compiled + error phase |
| Validation           | Ready       | Standard Schema, split at boot.                             | Same + output policy   |
| Error contract       | Ready       | Centralized map.                                            | Same                   |
| WebSocket parity     | **Blocker** | Skips auth/authorization/validation.                        | Same pipeline          |
| Trust proxy          | **Blocker** | `ctx.ip` spoofable.                                         | Correct                |
| Streaming            | Needs work  | Async iterables always SSE; no replay.                      | Explicit helpers       |
| Performance          | **Blocker** | 1.9–2.8× slower than Bun.                                   | Budgets met            |
| Startup              | Needs work  | 532–1,072 ms.                                               | ≤250 ms minimal        |

## Data

| Dimension         | Current     | Evidence                                         | v1 target                |
| ----------------- | ----------- | ------------------------------------------------ | ------------------------ |
| Model DSL/IR      | Ready       | Typed, frozen IR.                                | Same                     |
| Query engine      | Needs work  | Missing clauses; OFFSET iteration.               | Complete core            |
| Relations         | Needs work  | Silent gaps; no constraints; no pivot API.       | Complete or absent       |
| Migrations        | Needs work  | Additive-only generation; partial rollback.      | Real diff, safe rollback |
| Transactions      | Ready       | Savepoints + afterCommit.                        | Same                     |
| Search            | Ready       | FTS generated column + GIN.                      | Same                     |
| Auto-REST         | **Blocker** | Unscoped count, operator bugs, raw column names. | Correct or removed       |
| Multi-instance DB | Ready       | App-owned handle works.                          | Same                     |

## Application

| Dimension          | Current    | Evidence                                             | v1 target        |
| ------------------ | ---------- | ---------------------------------------------------- | ---------------- |
| Auth               | Needs work | Engine leaks; 3 precedence impls; global registry.   | One precedence   |
| Events/jobs        | Needs work | 3 overlapping systems; sync queue contract; globals. | One work runtime |
| Mail/storage/cache | Needs work | Placeholder queue; guard gaps; global cache.         | Coherent         |
| Client types       | Ready      | Strong inference; sealed Eden.                       | Instance-scoped  |
| UI                 | Needs work | Two SSR pipelines; dropped headers.                  | One pipeline     |
| Panel/UI-kit       | Needs work | 0.0.1, memory persistence, boot writes, thin tests.  | Deferred         |
| MCP                | Ready      | Best seal; complete transports.                      | Same             |

## Developer experience

| Dimension             | Current    | Evidence                                      | v1 target        |
| --------------------- | ---------- | --------------------------------------------- | ---------------- |
| Bootstrap             | Ready      | `defineApp` is tiny.                          | Same             |
| `defineX` consistency | Needs work | Conventions not uniformly followed.           | Enforced         |
| CLI/generators        | Ready      | 38 generators, scaffold verify.               | Same, no stubs   |
| Docs                  | Needs work | Stale (describes files that no longer exist). | Reconciled       |
| Testing               | Needs work | Strong gates, no type/coverage gate.          | Full harness     |
| Type inference        | Ready      | Strong at models/contracts.                   | Bounded + tested |
| Build/install         | Ready      | Workspace + scaffold verified.                | Same             |

## Production

| Dimension         | Current     | Evidence                                             | v1 target             |
| ----------------- | ----------- | ---------------------------------------------------- | --------------------- |
| Security review   | **Blocker** | 3 High defects (IP spoofing, REST parser, WS authz). | Fixed + tests         |
| Resource limits   | Needs work  | No production presets; unbounded structures.         | Bounded               |
| Dependency risk   | Needs work  | Elysia 2 RC pinned.                                  | Removed from the path |
| Observability     | Needs work  | Logger only; no metrics/tracing contract.            | Minimal metrics hooks |
| Graceful shutdown | Ready       | waitUntil drain + server stop.                       | Unified owner         |

## Totals

| Rating     | Count |
| ---------- | ----: |
| Ready      |     8 |
| Needs work |    19 |
| Blocker    |     7 |

**Verdict: not v1-ready by the criteria in this docset.** The blocking items are
structural (HTTP dispatch, DI/kernel, WebSocket parity, trust proxy, REST
security, performance) rather than cosmetic. This assessment is independent of
any earlier claim in `engineering/v1-readiness/`; it is based on the working
tree read in this session.
