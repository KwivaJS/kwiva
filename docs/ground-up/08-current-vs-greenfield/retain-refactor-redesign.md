# Decision ledger: retain / refactor / redesign / replace / remove / defer

> One decision per subsystem, with evidence, rationale and migration risk.
> Decisions: **A** retain · **B** refactor · **C** redesign · **D** replace ·
> **E** remove · **F** defer.

| #   | Subsystem                                 | Decision             | One-line rationale                                                        |
| --- | ----------------------------------------- | -------------------- | ------------------------------------------------------------------------- |
| 1   | Fetch-native HTTP base                    | **A**                | Correct foundation.                                                       |
| 2   | Definition/runtime split (`defineX` data) | **A**                | Correct and inspectable.                                                  |
| 3   | Acyclic package graph + engine seals      | **A**                | Enforced, valuable.                                                       |
| 4   | Standard Schema validation seam           | **A**                | Interoperable, no engine ownership.                                       |
| 5   | Model IR                                  | **A**                | Frozen contract, works.                                                   |
| 6   | Kysely SQL compilation                    | **A**                | One compiler, right boundary.                                             |
| 7   | Migration ledger + capability gating      | **B**                | Runner solid; generation unsafe.                                          |
| 8   | Error contract                            | **B**                | Right shape; needs dev/prod and aggregation.                              |
| 9   | Controller/contract/route builder         | **B**                | Good API; needs compile-path cleanup.                                     |
| 10  | Query engine                              | **B**                | Right architecture; incomplete clauses and hot spots.                     |
| 11  | Client (Eden + TanStack)                  | **B**                | Sealed well; singleton and WS config issues.                              |
| 12  | Auth engine (Better Auth)                 | **B**                | Keep engine, fix leaks and duplicate precedence.                          |
| 13  | Storage                                   | **B**                | Good adapter; fix guards and defaults.                                    |
| 14  | Mail                                      | **B**                | Core works; queue placeholders must go.                                   |
| 15  | CLI                                       | **B**                | Broad and real; stubs must be finished or removed.                        |
| 16  | UI                                        | **B**                | Substantial; collapse two SSR pipelines.                                  |
| 17  | Cache / KV                                | **C**                | Process singletons and JSON-everything are structural.                    |
| 18  | Context / runtime scope                   | **C**                | Seven ALS scopes and closure-heavy contexts are structural.               |
| 19  | DI / service container                    | **C**                | Eager bag cannot meet scope/override needs.                               |
| 20  | Modules (visibility)                      | **C**                | Current modules are namespaces.                                           |
| 21  | HTTP dispatch (dual pipeline)             | **C**                | The central performance and correctness problem.                          |
| 22  | Router ownership                          | **C**                | Must be Kwiva's to set precedence and hit the budget.                     |
| 23  | Middleware runtime                        | **C**                | Keep semantics, replace runner and add error phase.                       |
| 24  | Relations                                 | **C**                | Contract is incomplete; silent gaps are unacceptable.                     |
| 25  | REST generation                           | **C**                | Parser is incorrect and security-relevant; either fix properly or remove. |
| 26  | Events/jobs/workflows                     | **C**                | Three systems with duplicated retries.                                    |
| 27  | Lifecycle/resources                       | **C**                | No unified owner; unsafe disposal.                                        |
| 28  | Testing as boot seam                      | **C**                | Boot belongs to the kernel.                                               |
| 29  | Elysia as the HTTP engine                 | **D→F**              | Replace the dual ownership; keep as a bridge, then remove.                |
| 30  | Sync queue engine contract                | **D**                | Replace with async contract.                                              |
| 31  | Workflows (separate durable engine)       | **F**                | Defer until jobs is stable.                                               |
| 31  | Panel runtime persistence (memory)        | **F**                | Product completeness is not v1 of the framework.                          |
| 33  | `pagination.ts` duplicate                 | **E**                | Unused duplicate.                                                         |
| 34  | Dead IR surface (`audit`, `beforeFind`)   | **E** (or implement) | Declared but never executed.                                              |
| 35  | Facades / decorators / reflection style   | **E**                | Not present, and not to be introduced.                                    |

## Detail for the high-impact decisions

### C-21 HTTP dispatch (redesign)

- **Current:** Elysia routes, Kwiva pipeline in `beforeHandle`
  (`http/src/server/mount.ts:81-105`). Measured 2.63× slower on ping.
- **Ideal:** one handler on `Bun.serve`, compiled route table, one pipeline.
- **Migration:** implement the new engine behind the same `createServer`/`bootApp`
  seam, run the existing functional suite against both, then switch.
- **Risk:** high (WS, body parsing, OpenAPI).
- **Acceptance:** ping ≤1.15× bare Bun, all existing route tests green.

### C-19 DI (redesign)

- **Current:** eager factories, global name WeakMap, no scopes
  (`core/src/app/define-service.ts:72-134`).
- **Ideal:** typed provider graph with lifetimes and typed overrides.
- **Risk:** medium-high (resolver complexity).
- **Acceptance:** two isolated apps, overrides, cycle errors, disposal tests.

### C-25 REST (redesign or remove)

- **Current:** `meta.total` unscoped, operators applied as equality, OR ungrouped,
  relation field checks wrong (`data/src/rest/*`).
- **Decision:** fix with tests, or remove auto-REST from v1. Never ship the current
  behavior.

### F-31 Workflows (defer)

- **Current:** second durable engine with its own worker and leases.
- **Decision:** keep the package experimental; v1 ships one work runtime.

### D-29 Elysia (replace, keep as bridge)

- **Current:** engine owns server and routing.
- **Ideal:** Kwiva owns dispatch; Elysia is removed from the runtime path.
- **Bridge:** during migration, Elysia may keep serving while Kwiva's router and
  pipeline take over one route class at a time.
