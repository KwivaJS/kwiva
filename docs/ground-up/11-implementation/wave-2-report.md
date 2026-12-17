# Wave 2 report

> Kernel switchover · HTTP performance completion · Relations contract.
> Date 2026-12-11. Gate: green.

## Agents

| Agent | Scope                  | Result                                                                                                 |
| ----- | ---------------------- | ------------------------------------------------------------------------------------------------------ |
| K2    | `packages/core/src/**` | `createApp`/`AppInstance` on the new runtime; `createKernel` delegates; `@kwivajs/core/kernel` subpath |
| H2    | `packages/http/src/**` | Fast paths, string-walking router, single body read, presets, trustProxy tests                         |
| D2    | `packages/data/src/**` | Relation scoping parity, morphTo nesting, per-relation constraints, pivot writes                       |

## What landed

### Kernel (K2)

- `app/app.ts`: `createApp(definition, options)` on `RuntimeScope` + `ResourceStack` + provider graph + lifecycle; in-process `request()`; no server dependency.
- `app/providers/runtime.ts`: lazy singletons, request plans, typed overrides.
- Modules yield `ProviderModule`s; `resolveGraph` enforces visibility.
- `src/kernel.ts` subpath entry (added to `package.json` by the integrator).
- `createKernel` keeps its shape but delegates; `dispose()` aggregates failures and a boot failure closes the app.
- Core: **246 pass / 0 fail** (38 files), verified independently.

### HTTP (H2)

- `engine/fast-path.ts`: compact dispatch for routes with no middleware/validation/contract/hooks/bindings/permission/state/decoration.
- `engine/body.ts`: one body reader shared by both dispatch paths.
- Router: string-walking matcher, indexed params, `staticRoute()` fast path, decode only when `%` is present.
- Query parser: hand-written for plain strings; `URLSearchParams` only when decoding is needed.
- Chain: synchronous settle without a microtask for sync middleware.
- Server: synchronous kernel entry; upgrade probe skipped when no WS route exists.
- Documented dev/production/test limit presets.
- HTTP: **167 pass / 0 fail** (24 files), verified independently; typecheck green.

Note: the H2 subagent errored mid-run ("Git refresh failed") after leaving `fast-path.ts`
with a missing `QueryValues` import. The integrator fixed the import; the final
subagent report then arrived complete and its claims were verified.

### Data (D2)

- Pivot plans apply soft-delete and tenant filters (parity with direct relations).
- Nested eager loading under `morphTo` (grouped by concrete owner type); constraints through `morphTo` are a documented error.
- Per-relation constraints: `.with("comments", (q) => q.where(...))`.
- Pivot write API: `attach`/`detach`/`sync`/`toggle`, `withPivot<P>()`.
- `has`/`withCount`/`whereHas` propagate the host tenant (eager-load parity).
- Data: **228 pass / 0 fail** (32 files), verified independently; typecheck green.

## Integration work (integrator)

- Added `./kernel` to `packages/core/package.json` and regenerated the barrel snapshot
  (44 added symbol lines, nothing removed).
- Added `defineProvider` to `scripts/definex-allowlist.ts` and the curated API-reference
  factory table.
- Regenerated `docs/framework/api-reference.md`.
- Verified no test file was removed (19 pre-wave + 5 Wave 1 engine tests = 24 HTTP test files).

## Gate

`KWIVA_WORKSPACE_CONCURRENCY=4 bun run ci` → **all stages passed**.
Earlier runs failed on memory exhaustion (`paging file is too small`, exit 9) caused by
external processes, and on the `defineProvider` catalog row; both are resolved.

## Benchmark (Measured)

H2's report (median of several runs): ping 1.52×, param 1.42×, json 1.40×, mw3 1.48× of bare Bun.
Independent integrator run (single run, 32 connections, 3 s):

| Scenario |  Kwiva | bare Bun |     ratio | Wave 1 ratio |
| -------- | -----: | -------: | --------: | -----------: |
| ping     | 37,894 |   50,831 | **1.34×** |        1.78× |
| param    | 34,724 |   47,860 | **1.38×** |        2.49× |
| json     | 31,607 |   29,590 | **0.94×** |        1.67× |
| mw3      | 44,919 |   48,233 | **1.07×** |        2.25× |

Startup: 178–249 ms.

**Reading:** variance on this shared host is high (bare Bun itself ranged 20k–85k across
runs), so the exact ratio moves. The consistent conclusion across runs is that Kwiva is
now roughly **1.1–1.5×** of bare Bun, with json and middleware at or near parity in the
latest run. The ping/param budgets (≤1.15–1.3×) are close but not yet proven under a
median-of-3 protocol.

## Public API changes

- Added: `@kwivajs/core/kernel` subpath (`createApp`, `AppInstance`, `defineProvider`,
  `ProviderRuntime`, lifecycle/resource/scope types).
- Additive data relation API (`.with(rel, constraint)`, `withPivot<P>()`, pivot writes).
- HTTP: none (the engine is internal).

## Debt closed / moved

- TD-01 (trust proxy): fixed and tested at the HTTP level.
- TD-11 (no DI): the provider runtime now exists; legacy service bag still used by `createKernel`.
- TD-12 (module visibility): enforced for module-owned providers.
- TD-37 (relations contract): closed for scoping/nesting/constraints/pivot writes; through/morph aggregates remain.
- TD-33: middleware chain optimized.

## Risks / notes

- The host is shared and noisy; benchmark ratios need a median-of-3 protocol for release claims.
- Two `defineService` implementations now exist (legacy in `app/define-service.ts`, new in
  `app/providers/define-provider.ts`). Wave 3 must reconcile them before exporting both widely.
- External concurrent edits continue in the working tree (risk R17).
