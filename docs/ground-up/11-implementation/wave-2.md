# Wave 2 specification

> Kernel switchover · HTTP performance completion · Relations contract.
> Owners: K2 → `packages/core/src/**`, H2 → `packages/http/src/**`,
> D2 → `packages/data/src/**`. Same hard rules as Wave 1
> (`README.md`, `file-ownership.md`). Gate: full `bun run ci`.

## Agent K2 — kernel switchover

**Goal.** Make the Wave 1 foundations the real application runtime while keeping
the existing `createKernel` seam working.

Deliverables:

1. `packages/core/src/app/app.ts`: `createApp(definition, options)` returning an
   `AppInstance` built on `RuntimeScope`, `ResourceStack`, the provider graph and
   the lifecycle state machine. Boot/dispose/close; `request(input)` for in-process
   use; no server dependency.
2. `packages/core/src/app/providers/runtime.ts`: instantiate singletons lazily,
   request-scoped providers from a `RequestPlan`, typed test overrides.
3. Module integration: `assembleModules` yields provider modules with
   `providers`/`exports`; `resolveGraph` enforces visibility.
4. `packages/core/src/kernel.ts`: a subpath entry file re-exporting the new runtime.
   Do **not** edit `package.json` (integrator adds the subpath).
5. A compatibility bridge: `createKernel` delegates to `createApp` internally or
   remains as-is with an adapter; existing tests must pass.
6. Tests: two app instances in one process with different providers/overrides;
   boot failure disposes; close aggregates; visibility violation; request scope.

**Constraint.** Additive where possible. If an existing export must change, stop
and report instead of changing it.

## Agent H2 — HTTP performance completion

**Goal.** Close the remaining gap on the two weak paths and harden production
behavior. Baseline (same-machine, 32 conn, 3 s):
ping 47,941 (1.78× Bun), param 33,263 (2.49×), json 33,724 (1.67×), mw3 25,061 (2.25×).

Required:

1. Profile and optimize the dynamic-param path (params allocation/decoding,
   context creation, pipeline overhead).
2. Optimize the middleware path (chain runner, context extension merge).
3. Add fast paths: a route with no middleware, no validation, no contract runs a
   direct handler with the minimal context; static routes skip dynamic logic.
4. Verify/complete: HEAD→GET, OPTIONS preflight, 405 `Allow`, single body parse,
   `trustProxy` behavior test at the HTTP level (not just the helper).
5. Production presets for server limits with documented defaults.
6. Tests for every behavior; keep all existing tests.

Acceptance: param ≤2.0× Bun, mw3 ≤1.8× Bun, ping ≤1.5× Bun on the same run (recorded
median of 3); no regression in json.

## Agent D2 — relations contract

**Goal.** Make the declared relation kinds behave consistently and add the pivot
write API.

Required:

1. Apply soft-delete and tenant filters consistently in `manyToMany` /
   `morphToMany` query plans (they currently omit them, unlike direct relations).
2. Nested eager loading under `morphTo`: either implement it or throw a clear,
   documented error (no silent skip).
3. Per-relation eager-load constraints: `.with("comments", (q) => q.where(...))`.
4. Pivot write API on manyToMany handles: `attach`, `detach`, `sync`, `toggle`,
   with typed pivot columns.
5. Tests on PGlite covering each behavior, including tenant/trashed consistency
   between eager loading and `has`/`withCount`.

Do not touch migrations in this wave.

## Integrator

After the three report: archive-diff ownership check, cross-package edits, full CI,
benchmark, `wave-2-report.md`.
