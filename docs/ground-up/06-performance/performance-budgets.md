# Performance budgets

> Targets per layer. Budgets are engineering limits, not marketing claims, and
> are enforced by the benchmark harness where stable.

## 1. Request-path budgets

Relative to bare `Bun.serve` on the same machine and workload:

| Scenario             | Current (Measured) |  Budget | Status   |
| -------------------- | -----------------: | ------: | -------- |
| Static GET, text     |       2.63× slower | ≤ 1.15× | **fail** |
| Dynamic 1 param      |       2.80× slower | ≤ 1.30× | **fail** |
| JSON POST echo       |       2.69× slower | ≤ 1.30× | **fail** |
| 3 no-op middleware   |       1.92× slower | ≤ 1.35× | **fail** |
| Validated query      |   not isolated yet | ≤ 1.50× | pending  |
| Controller + service |   not isolated yet | ≤ 1.60× | pending  |

## 2. Allocation budgets (per request)

| Item                       | Current                                 | Budget                                     |
| -------------------------- | --------------------------------------- | ------------------------------------------ |
| Context objects            | 1 spread + 17 closures + Set + Response | **1 object, 0 closures, 0 Response**       |
| Middleware `next` closures | 1 per middleware                        | **1 per request**                          |
| ALS entries                | several                                 | **1**                                      |
| Header/cookie parses       | 1 each (cached)                         | 1 each, lazy                               |
| Body parses                | Elysia + possible Kwiva re-parse        | **exactly 1**                              |
| Validation passes          | 1 per section (+ output)                | 1 per declared section; output off in prod |

## 3. Router micro-budgets

| Case                        | Budget                        |
| --------------------------- | ----------------------------- |
| Static match                | ≤ 1.2× a plain `Map.get`      |
| Dynamic 1–3 params          | ≤ 1.5× rou3 on the same table |
| 100-route table, worst case | ≤ 100 ns/op                   |
| 404                         | ≤ dynamic match cost          |
| 405                         | one extra set lookup          |

## 4. Startup budgets

| Case                                 |      Current |                         Budget |
| ------------------------------------ | -----------: | -----------------------------: |
| Minimal app (source mode)            |      ~530 ms |                       ≤ 250 ms |
| Reference app 100 routes / 20 models | not measured | ≤ 1.5 s source, ≤ 400 ms built |
| CLI cold start                       | not measured |                       ≤ 400 ms |

## 5. Memory budgets

- No growth over 100k requests (heap after GC within 5% of baseline).
- WebSocket inbox bounded.
- Rate-limit buckets evicted.
- Cache tag index bounded.

## 6. Data-layer budgets

| Case                                   | Budget                 |
| -------------------------------------- | ---------------------- |
| Query-builder overhead over raw Kysely | ≤ 15%                  |
| Hydration                              | ≤ 20% of query time    |
| Eager load N+1                         | **zero** extra queries |
| Migration diff on 20 models            | ≤ 1 s                  |

## 7. Enforcement

- Benchmarks run on demand/nightly (environment-sensitive), not on every CI run.
- A recorded budget table is compared to the latest artifact; a >20% regression
  fails the nightly job.
- Micro-benchmarks for the router and middleware runner can run in CI with a
  generous tolerance.
- Allocation budgets are asserted in unit tests where Bun exposes heap stats.

## 8. Honesty rules

- A budget is "pending" until measured.
- Numbers from different machines are never compared.
- A failed budget is reported as failed, not explained away.
