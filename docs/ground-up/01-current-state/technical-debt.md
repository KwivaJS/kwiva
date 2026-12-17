# Technical debt register (current state)

> Consolidated, evidence-cited, prioritized. IDs are stable and referenced by the
> greenfield documents. Severity: **Critical** (security/correctness, must fix before
> any release), **High** (blocks the architecture), **Medium** (real but local),
> **Low** (cleanup).

## Status after Wave 1 (2026-12-10)

- **Fixed:** TD-02 (REST parser), TD-05 (REST operators) — verified by regression tests.
- **Closed:** TD-10 (dual HTTP dispatch) — the request path is one pipeline; the
  Elysia bridge remains only for explicitly mounted plugins.
- **Improved:** TD-31 (ping 2.63× → 1.78× of bare Bun), TD-32/TD-33 (engine context
  and chain reworked; further allocation budgets pending).
- **Open:** everything else, including TD-01 (trust-proxy wiring), TD-03 (WS auth),
  TD-04 (storage guards), and the kernel/DI items now in progress in Wave 2.

## Status after Wave 2 (2026-12-11)

- **Fixed:** TD-01 (trust proxy, tested at the HTTP level).
- **Closed/partial:** TD-11 (provider runtime exists; legacy service bag still backs
  `createKernel`), TD-12 (module visibility enforced), TD-37 (relation scoping,
  morphTo nesting, per-relation constraints, pivot writes).
- **Improved:** TD-31 (latest ratios 1.07–1.38× of bare Bun across scenarios),
  TD-33 (middleware chain).
- **Open:** TD-03 (WS authorization now shares the pipeline in the new engine; the
  legacy path must be verified end-to-end), TD-04 (storage guards), TD-04x
  cache/KV process singletons, TD-16 (three background systems), TD-19 (two SSR
  pipelines), the panel/product items, and the two `defineService` implementations.

## Status after Wave 3 (2026-12-11)

- **Closed:** TD-04 (storage key guards on every operation), the cache/KV process
  singletons (instance constructors; ambient accessors deprecated), the auth
  precedence duplication (one `decide()`), and events' private retry loop.
- **Improved:** engine-derived public types removed from auth; policy registry is
  app-scoped.
- **Open:** TD-16's jobs half (async queue contract, leases, instance-owned worker),
  TD-19 (two SSR pipelines), TD-14 residue (deprecated ambient facades),
  TD-38 (migration generation), the panel/ui-kit products, and the client/testing/CLI
  items in `09-v1-readiness/implementation-roadmap.md`.

## Status after Wave 4 (2026-12-13)

- **Closed:** TD-16 (jobs is one async, lease-based runtime; events delegates to it),
  TD-38 (real migration diff, unique names, all-or-nothing rollback), TD-19 (one UI
  SSR pipeline), the client process singleton (deprecated facade only).
- **Improved:** worker crash recovery through leases; pg-boss without a local mirror;
  pivot/tenant/trashed parity across relations.
- **Open:** TD-14 residue (deprecated ambient facades across cache/KV/storage/client/
  jobs/events), testing as the production boot seam, CLI stubs, the auto-REST product
  decision, panel/ui-kit completeness, and reconciliation of `docs/framework`.

## Status after Wave 5 (2026-12-13)

- **Closed:** the Elysia dependency in `@kwivajs/http` and TD-17/TD-18 for the HTTP
  surface (no engine type or engine accessor is public); the compatibility bridge and
  the dead WebSocket mount are gone.
- **Follow-up recorded:** package test scripts scan `dist`, so stale compiled tests can
  fail `unit` before `build` runs.
- **Remaining as above**, plus `@elysia/eden` in the client (separate engine decision)
  and the `http → data/events` edges.

## Status after the Elysia package removal (2026-12-13)

- **Closed:** all Elysia packages. `@elysia/eden` was the last one; the client now uses
  a native fetch transport over the route map. No Elysia package appears in any
  manifest, source import or installed module. (evlog's optional-peer metadata in the
  lockfile is third-party and not a dependency.)
- **Added:** `OpenAPIOptions.docsScriptUrl` for a self-hosted API-reference bundle.
- **Remaining:** the `http → data/events` edges, package test scripts scanning `dist`,
  the deprecated ambient facades, and `docs/framework` reconciliation.

## Security / correctness

| ID    | Sev      | Finding                                                                                                       | Evidence                                                                    |
| ----- | -------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| TD-01 | Critical | `ctx.ip` is header-derived even when `trustProxy` is off; rate limits and logs are spoofable                  | `http/src/pipeline/before-handle.ts:187-197`; `pipeline/context.ts:364-381` |
| TD-02 | Critical | REST filters/sorts inject raw field names as columns; metadata count is unscoped; multi-value OR is ungrouped | `data/src/rest/parse-rest-query.ts:77,105,271-272`; `rest/routes.ts:215`    |
| TD-03 | High     | WebSocket pipeline skips `prepare`, model binding, `authorize`, `permission`; messages unvalidated            | `http/src/websocket/upgrade.ts:92-107`; `websocket/connection.ts:219-224`   |
| TD-04 | High     | Storage tenant-key guard only enforced in `clear()`                                                           | `storage/src/storage/disk.ts:118-126,230`                                   |
| TD-05 | Medium   | REST comparison operators (`gte`, `lt`, …) applied as equality                                                | `data/src/rest/parse-rest-query.ts:270-281`                                 |
| TD-06 | Medium   | Panel boot writes generated code into the app source tree                                                     | `testing/src/boot/panel.ts:39`; `panel/src/build/pages.ts:27-57`            |
| TD-07 | Medium   | `migrateDown` can partially roll back a batch                                                                 | `data/src/migrations/runner.ts:202-217`                                     |
| TD-08 | Medium   | Auto-generated migration is always named `auto_generated`; a second one is treated as applied                 | `data/src/migrations/render.ts:49`                                          |
| TD-09 | Medium   | Keyv failed-init promise cached forever                                                                       | `core/src/store/keyv-adapter.ts:33-45,101-104`                              |

## Architecture

| ID    | Sev    | Finding                                                                                                                                 | Evidence                                                                                                                     |
| ----- | ------ | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| TD-10 | High   | Dual HTTP dispatch: full Kwiva pipeline inside Elysia `beforeHandle`                                                                    | `http/src/server/mount.ts:81-105`                                                                                            |
| TD-11 | High   | No DI: eager service bag, no scopes/overrides, two-phase publication bug                                                                | `core/src/app/kernel.ts:84-110`; `app/define-service.ts:72-84`                                                               |
| TD-12 | High   | Modules have no visibility boundary                                                                                                     | `core/src/app/modules/*`                                                                                                     |
| TD-13 | High   | Production boot orchestration lives in `@kwivajs/testing`                                                                               | `testing/src/boot/boot-app-root.ts`; `cli/src/server/serve.ts:8`                                                             |
| TD-14 | High   | Process-global singletons (cache, kv, rate limit, service names, jobs, events, mail, storage, auth registry) defeat multi-app isolation | `core/src/cache/cache.ts:298-320`; `kv/kv.ts:134-157`; `app/define-service.ts:32`; `testing/src/boot/global-resets.ts:45-69` |
| TD-15 | High   | Seven ALS scopes entered per request                                                                                                    | `core/src/context/*`; `http/src/pipeline/before-handle.ts:203-212`                                                           |
| TD-16 | High   | Three overlapping background-execution systems (jobs, workflows, queued events) with three retry implementations                        | `jobs`, `workflows`, `events` packages                                                                                       |
| TD-17 | Medium | Engine types leak from public barrels (auth, workflows, jobs-pg-boss)                                                                   | see `api-analysis.md` §5                                                                                                     |
| TD-18 | Medium | `getElysia` publicly exports the sealed engine                                                                                          | `http/src/server/index.ts:3`                                                                                                 |
| TD-19 | Medium | Two SSR pipelines in `@kwivajs/ui`                                                                                                      | `ui/src/render/renderer.ts:172-240` vs `render/route.ts:265-344`                                                             |
| TD-20 | Medium | Jobs worker has no leases/crash recovery; pg-boss mirror lacks multi-process consistency                                                | `jobs/src/worker/worker.ts:10-12`; `jobs-pg-boss/src/mirror.ts:298-314`                                                      |
| TD-21 | Medium | Panel persistence is memory-only despite declared models                                                                                | `panel/src/server/context.ts:27-37`; `persistence/internal-units.ts:19-120`                                                  |
| TD-22 | Medium | Storage records every operation in memory by default                                                                                    | `storage/src/storage/disk.ts:43-47,62`                                                                                       |

## API / types

| ID    | Sev    | Finding                                                                       | Evidence                                                             |
| ----- | ------ | ----------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| TD-23 | High   | No public/internal API split; 30 entry points; internals exported             | `api-analysis.md` §1                                                 |
| TD-24 | Medium | Opaque `object` unit seams allow any value as a controller/model              | `core/src/app/define-app.ts:18-44`                                   |
| TD-25 | Medium | `defineConfig` doesn't validate; only app/logger validated                    | `core/src/config/define-config.ts:42-45`; `config/validate.ts:16-39` |
| TD-26 | Medium | `ModelCore` restates the query surface (drift)                                | `data/src/model/types.ts:227-330`                                    |
| TD-27 | Medium | No type-level inference gate; compiler cost unmeasured                        | `test/functionality/*`                                               |
| TD-28 | Low    | `defineWorkflow` requires an explicit name (inconsistent with const identity) | `workflows/src/definition/define-workflow.ts:38-40`                  |
| TD-29 | Low    | `abort()` silently discards headers                                           | `core/src/helpers/abort.ts:19-27`                                    |
| TD-30 | Low    | Logger advertises a debug level but has no `debug` method                     | `core/src/logger/logger.ts:11-27`                                    |

## Performance

| ID    | Sev    | Finding                                                                      | Evidence                                                                                          |
| ----- | ------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| TD-31 | High   | Measured 1.9–2.8× slower than bare Bun; 2.5×+ startup                        | `01-current-state/performance-analysis.md`                                                        |
| TD-32 | Medium | Per-request context allocates ~17 closures, a Set, and an unused Response    | `http/src/pipeline/context.ts:287-355`                                                            |
| TD-33 | Medium | One `next` closure per middleware per request                                | `http/src/pipeline/before-handle.ts:80-88`                                                        |
| TD-34 | Medium | Cache/KV JSON-encode through Keyv on every access                            | `core/src/store/encoding.ts:22-59`                                                                |
| TD-35 | Medium | OFFSET-based `chunk`/`lazy`; sequential `searchAcross`; second count in REST | `data/src/query/actions/iterate.ts:25-75`; `search/search-across.ts:93-139`; `rest/routes.ts:215` |
| TD-36 | Low    | Dev watcher polls the tree and spawns `bun -e` for generation markers        | `cli/src/server/dev.ts:74-128`                                                                    |

## Data / ORM

| ID    | Sev    | Finding                                                                                                                                             | Evidence                                                                 |
| ----- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| TD-37 | High   | Relations are 80% implemented with silent gaps (no constraints, morphTo nesting, pivot writes; inconsistent soft-delete/tenant in manyToMany plans) | `01-current-state/orm-analysis.md` §4                                    |
| TD-38 | Medium | Migration generation is additive-only and not drift-safe                                                                                            | `data/src/migrations/generate.ts:84-144`                                 |
| TD-39 | Medium | Postgres-only reality behind a driver abstraction                                                                                                   | `data/src/query/grammars/pg.ts`; `migrations/*`                          |
| TD-40 | Low    | `audit` columns declared but never populated; `beforeFind`/`afterFind` never dispatched                                                             | `model/concerns/system-fields.ts:39-52`; `core/src/model/hooks.ts:23-24` |

## Tooling / docs

| ID    | Sev    | Finding                                                                                    | Evidence                                                             |
| ----- | ------ | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| TD-41 | Medium | `config:cache` is write-only (never read at boot)                                          | `cli/src/commands/ops.ts:162-173`; `server/config-sections.ts:14-19` |
| TD-42 | Medium | `panel:build`/`panel:doctor` are stubs                                                     | `cli/src/commands/panel.ts:21-31`                                    |
| TD-43 | Low    | `stub:publish` miscounts; `--check` treated as dry-run                                     | `cli/src/make/stubs.ts:28-34`; `commands/ops.ts:307-308`             |
| TD-44 | Medium | Documentation describes files that no longer exist (e.g. `http/src/pipeline/lifecycle.ts`) | Verified against the working tree                                    |

## Assessment

The Critical/High set is concentrated in two areas: the HTTP/WS pipeline and the
data/REST edge. The architectural High set (TD-10 to TD-16) is what the
greenfield design addresses; the rest are local repairs.
