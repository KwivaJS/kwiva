# Implementation strategy

> Three strategies evaluated; one recommended.

## Strategy A — Incremental evolution

Fix defects in place, optimize the existing pipeline, add DI gradually.

**Work.** Fix REST/parser/trustProxy/WS auth, context allocation, middleware closures, ALS count; add a lightweight provider registry beside the service bag; keep Elysia.

**Pros.** Continuous delivery, low risk, no big-bang.
**Cons.** The dual dispatch stays, so the performance budget (≤1.15×) is unreachable; DI grafted onto the eager bag creates two dependency systems; modules stay namespaces; the kernel still has no lifecycle owner.
**Expected outcome.** Maybe 1.5–1.8× slower than bare Bun, better correctness, but the architectural ceiling remains.

## Strategy B — Selective subsystem reconstruction (recommended)

Keep the sound foundation; rebuild the structurally inadequate subsystems.

**Keep:** core contracts, Fetch-native base, defineX/data model, IR, Kysely compilation, dialect seal, auth engine, storage adapter, client engine seal, package names/graph, CLI command surface, architectural gates.

**Rebuild:** HTTP dispatch + router ownership, context/runtime scope, DI/kernel, module visibility, lifecycle/resources, middleware runner, background runtime (events/jobs), relations contract, migration generation, REST generation (or remove).

**Pros.** Addresses every structural finding while preserving the tested engines; migration can proceed subsystem by subsystem with the existing functional suite as a safety net; achievable performance target; no reimplementation of the ORM from zero.
**Cons.** Large, multi-phase; hybrid states during migration; requires bridge code and discipline.
**Risk.** Medium-high, managed by per-subsystem acceptance tests.

## Strategy C — Complete ground-up reconstruction

New repository, all code rewritten.

**Pros.** Cleanest possible design; no legacy constraints.
**Cons.** Reimplements 91k lines including working ORM/auth/UI engines; loses years of edge-case tests; 12–18 months before user value; high delivery risk; the design insights can be captured without discarding the code.
**Outcome.** Only justified if the current code were unsalvageable, which the analysis does not support: the data engine, seals, and defineX architecture are genuinely good.

## Comparison

Scores 1 (worst) to 5 (best), assessed against the evidence.

| Criterion                   |      A |      B |      C |
| --------------------------- | -----: | -----: | -----: |
| Architectural quality       |      2 |      5 |      5 |
| Performance potential       |      2 |      5 |      5 |
| Developer experience        |      3 |      4 |      4 |
| Type safety                 |      3 |      4 |      4 |
| Implementation cost         |      5 |      3 |      1 |
| Migration complexity        |      5 |      3 |      2 |
| Delivery risk               |      5 |      3 |      1 |
| Long-term maintainability   |      2 |      5 |      5 |
| Time to v1                  |      5 |      3 |      1 |
| Preserves verified behavior |      5 |      5 |      1 |
| **Total**                   | **37** | **40** | **29** |

## Recommendation

**Strategy B.** The foundation (contracts, data engine, seals, defineX) is worth
keeping; the HTTP dispatch, dependency/runtime model, module system, lifecycle and
background runtime are not. Strategy B is the only option that both fixes the
measured structural problem and keeps the working engines.

## Execution order

1. **HTTP engine** (largest measured gain): new dispatch behind the existing
   `createServer`/`bootApp` seam, functional suite green, then switch.
2. **Runtime scope + context + resources**.
3. **Providers + kernel + modules**.
4. **Background runtime** (events/jobs) and cache/KV instance scoping.
5. **Data**: relations, migrations, REST, hot spots.
6. **Auth/authorization consolidation**.
7. **Products** (client/UI/panel/UI-kit) and CLI cleanup.
8. **Examples, migration guide, release**.

Each step ends green (`bun run ci`) and keeps the previous public API working through a bridge where feasible.

## Decision checkpoint

If step 1 cannot reach ≤1.3× bare Bun with the new engine, the fallback is
Strategy A for HTTP (Elysia native lifecycle only, no second pipeline), which
still removes the largest cost. The rest of Strategy B is unaffected.
