# Risks

> Technical and delivery risks, with mitigation and an early-warning signal.
> Likelihood/Impact: L/M/H.

## Technical

| ID  | Risk                                                                  | L   | I   | Mitigation                                                                                                      | Early signal                           |
| --- | --------------------------------------------------------------------- | --- | --- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| R1  | HTTP rewrite breaks WebSocket, body parsing or OpenAPI                | H   | H   | Port features one class at a time; run the existing functional suite against both engines; parity tests HTTP/WS | Failing WS or upload tests             |
| R2  | Provider/kernel resolver grows complex and buggy                      | H   | H   | Boot-time graph with exhaustive cycle/missing tests; small API; no runtime mutation                             | Cycle errors, override mismatches      |
| R3  | One ALS scope is slower than several                                  | M   | M   | Measure first; keep separate scopes if the composite is slower                                                  | Benchmark regression                   |
| R4  | Performance budget not reached after the rewrite                      | M   | H   | Step-by-step benchmark; budget gates; fallback is Elysia-native single pipeline                                 | Ping stays >1.4×                       |
| R5  | Migration diff generates destructive/wrong SQL                        | M   | H   | Never auto-apply; review tests; apply-twice test; dry-run output                                                | Diff tests fail                        |
| R6  | Type inference regresses under the new generics                       | M   | M   | Type-test gate; tsc time budget; small public generics                                                          | Type tests fail; tsc slows             |
| R7  | Hidden global state survives the refactor                             | H   | H   | Two-instance isolation tests; grep gate for module-level mutable singletons                                     | Isolation test fails                   |
| R8  | Engine churn (Elysia RC, Better Auth, PGlite)                         | M   | M   | Seals; pin versions; remove Elysia from the path                                                                | Dependency upgrade breaks              |
| R9  | Benchmark environment unreliable (Windows, shared CPU)                | H   | M   | Median of runs, same-machine comparisons, record environment; Linux CI for stable figures                       | Variance >30%                          |
| R10 | Data layer scope (relations/migrations/REST) is larger than estimated | H   | M   | Prioritize P0 relations/migrations; remove REST if not correct                                                  | Milestone slip                         |
| R11 | Documentation drifts again                                            | H   | M   | Generated API reference + drift gate; docs in the definition of done                                            | Gate failure                           |
| R12 | Hybrid migration state causes double maintenance                      | H   | H   | Per-subsystem cutover with bridge removed in the same milestone                                                 | Two implementations alive >1 milestone |

## Delivery

| ID  | Risk                                                                                                                       | L   | I   | Mitigation                                                                                                                              |
| --- | -------------------------------------------------------------------------------------------------------------------------- | --- | --- | --------------------------------------------------------------------------------------------------------------------------------------- |
| R13 | Scope creep from products (panel, ui-kit, workflows)                                                                       | H   | H   | v1 criteria exclude them; explicit deferral list                                                                                        |
| R14 | Uncommitted working tree is lost or mixed with the refactor                                                                | M   | H   | Snapshot/commit the current tree before starting; branch per subsystem                                                                  |
| R15 | Solo-maintainer bandwidth                                                                                                  | H   | H   | Prioritize P0/P1; parallel subagent work where possible; no rewrite of the data engine                                                  |
| R16 | v1 announced before it is ready                                                                                            | M   | M   | Release criteria checklist; this scorecard                                                                                              |
| R17 | **Concurrent external edits to the same working tree** (observed in Wave 1: ui-kit, cli, panel changed by another process) | H   | M   | Own disjoint package paths per agent; archive-diff attribution after each wave; never revert external work; re-run gates before release |

## Top three

1. **R1 + R4** (HTTP rewrite correctness and speed) determine whether the whole
   strategy succeeds.
2. **R2** (kernel/DI) is the second structural pillar.
3. **R13/R15** (scope and bandwidth) are the most likely causes of failure that
   are not technical.
