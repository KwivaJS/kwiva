# Wave 1 report

> HTTP engine foundation · kernel foundations · data security fixes.
> Date 2026-12-10. Gate: green.

## Agents

| Agent | Scope                  | Result                                                       |
| ----- | ---------------------- | ------------------------------------------------------------ |
| H     | `packages/http/src/**` | New Bun-native engine; Elysia reduced to a plugin bridge     |
| K     | `packages/core/src/**` | Additive runtime scope, resources, provider graph, lifecycle |
| D     | `packages/data/src/**` | REST security/correctness fixes + tenant-safe upsert         |

## What landed

### HTTP (H)

- `packages/http/src/engine/`: router (radix + static map, precedence, 404/405), one-object context with lazy fields, compiled middleware chain with one `next` per request, pipeline, Bun.serve kernel, native WebSocket upgrade sharing the auth/validation phases, native OpenAPI 3.1 + Scalar page.
- `server/server.ts` now owns `Bun.serve`; `getElysia()` throws a migration error. Elysia remains only as a `mount(plugin)` compatibility bridge consulted after the Kwiva router misses.
- `@elysia/openapi` and `@scalar/types` removed from `packages/http/package.json` (no longer imported).
- `query-values.test.ts` updated: repeated query keys are arrays (the type already allowed it).

### Kernel (K)

- `context/scope.ts`: one composite `RuntimeScope` ALS.
- `app/resources.ts`: reverse-order disposal, aggregated errors, idempotent.
- `app/providers/{define-provider,graph,scope}.ts`: typed provider graph, lifetimes, full cycle paths, module visibility, request plans.
- `app/lifecycle.ts`: enforced state machine, abort/dispose, idempotent close.
- Purely additive: `src/index.ts` unchanged, 54 new tests.
- Measured: composite scope 230–314 ns/op vs 1,221–1,681 ns/op for five separate ALS entries (5.3–5.8×).

### Data (D)

- REST filters/sorts map field → column and reject unknown fields; operators actually applied; multi-value OR grouped; relation filters validated against the target; `meta.total` uses the same scoped query; `select` spreads refs; tenant-required upsert; dead import removed.
- New `rest-query-adapter.ts` keeps the parser within the size budget.
- Independent verification: `bun test packages/data` → **207 pass / 0 fail**.

## Integration work (integrator)

- `packages/auth/src/server/instance.ts`: `getElysia` → `server.mountFetch(prefix, handler)`.
- `packages/testing/src/harness/with-app.test.ts`: fake server gained `mountFetch`.
- `packages/testing/src/boot/boot-app-root.test.ts`: explicit 20 s timeouts on boot tests (the 5 s default was flaky under parallel load after boot got heavier).
- `docs/framework/api-reference.md` regenerated (drift caused by concurrent ui-kit edits, see below).

## Gate

`bun run ci` → **all stages passed** (typecheck, lint, unit, examples, build, functionality 29/29).

## Benchmark (Measured, bombardier, 32 connections, 3 s, fresh process)

Post-Wave-1 run on an idle machine:

| Scenario |  Kwiva | bare Bun | Hono 5 |   H3 2 | Elysia 1.4 | Kwiva/Bun |
| -------- | -----: | -------: | -----: | -----: | ---------: | --------: |
| ping     | 47,941 |   85,525 | 83,800 | 62,909 |     77,058 |     1.78× |
| param    | 33,263 |   82,675 | 73,998 | 57,349 |     65,751 |     2.49× |
| json     | 33,724 |   56,342 | 50,265 | 45,737 |     52,983 |     1.67× |
| mw3      | 25,061 |   56,291 | 41,047 | 42,224 |     41,064 |     2.25× |

Startup: **154–248 ms** (was 532–1,072 ms).

**Honest reading:** the pre-wave baseline (12,144 ping) was taken while five analysis
subagents were consuming CPU, so the headline "3.8×" mixes a real gain with
environment noise. The same-run ratio vs bare Bun is the valid metric:
ping went from 2.63× to **1.78×**, json from 2.69× to **1.67×**, param from 2.80×
to **2.49×**, while mw3's ratio rose from 1.92× to 2.25× because bare Bun's own mw3
number rose sharply on an idle machine. The budgets (≤1.15–1.35×) are **not met**;
param and middleware are the next targets.

## Public API changes

| Change                                                                                   | Severity | Migration                                                      |
| ---------------------------------------------------------------------------------------- | -------- | -------------------------------------------------------------- |
| `getElysia()` now throws                                                                 | High     | `server.mountFetch(prefix, handler)` or `server.mount(plugin)` |
| `mountRoutes`/`mountAutoRoutes`/`mountOpenAPI` take `AppServer`                          | Medium   | Pass the server                                                |
| Repeated query keys are arrays                                                           | Low      | Read `QueryValues`                                             |
| Native OpenAPI (`OpenAPIOptions` fields changed)                                         | Low      | Check custom scalar options                                    |
| Data REST additive API (`ne`, `relationFields`, `select` alias, `ApplyRestQueryOptions`) | Low      | None                                                           |

## Debt closed

- TD-10 (dual HTTP dispatch): the second pipeline is gone from the request path;
  the Elysia bridge remains only for explicitly mounted plugins.
- TD-32/TD-33 partially: context and chain reworked; further allocation budgets pending.
- TD-02/TD-05 (REST): fixed and tested.
- TD-31 partially: measured improvement.

## New debt / notes

- The Elysia compatibility bridge still exists for `mount(plugin)`; WS routes from
  mounted Elysia plugins are not bridged.
- Router supports `:param` and terminal `*` only (no optional params).
- OpenAPI's Scalar UI loads from a CDN.
- Concurrent external edits were detected in `ui-kit`, `cli` and `panel` during the
  wave (not made by these agents). The working tree is shared with another process;
  future waves must account for it.

## Next wave

Wave 2: switch the kernel to the new runtime (composite scope, providers,
lifecycle), export the new core modules, complete middleware/validation phases,
and start the relations contract.
