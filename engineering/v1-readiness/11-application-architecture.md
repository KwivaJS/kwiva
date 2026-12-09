# 11 — Application architecture and framework completeness

**Spec baseline:** [`docs/framework/03-architecture-overview.md`](../../docs/framework/03-architecture-overview.md),
[`ADR-0013`](../../docs/framework/adr/ADR-0013-convention-based-assembly.md),
[`ADR-0024`](../../docs/framework/adr/ADR-0024-shared-boot-seam.md)

## The composition model

Kwiva has a four-stage application architecture:

1. **Definition** — `defineApp(options)` returns an `AppDefinition` record
   (`core/src/app/define-app.ts:60-63`). Default folders are discovered, not
   listed.
2. **Discovery/assembly** — `assembleApp(app, root)` reads units from
   `src/app/**` (`core/src/app/assemble.ts`, `discover.ts`).
3. **Kernel composition** — `createKernel` loads config, applies host-provided
   section initializers, instantiates services, mounts host units and returns a
   disposer (`kernel.ts:59-108`). Core deliberately knows nothing about mail,
   events, or HTTP — they are injected seams.
4. **Server mounting** — `bootApp` mounts controllers, WS routes, model
   auto-routes and OpenAPI onto an `AppServer` (`http/src/server/boot.ts:37-75`).

A shared seam (`testing/src/boot/boot-app-root.ts:188-258`) composes these for
CLI dev and tests; it boots but never listens. This is a genuinely good design:
one composition path, no global app singleton, explicit ownership.

## What is complete at the application level

| Capability     | Implementation                                                                                                         | Notes                                                                         |
| -------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Config         | `defineConfig`, `src/config/*.ts`, env overrides, validators (`core/src/config/`)                                      | 10 sections applied by one seam (`testing/src/boot/config-sections.ts:25-61`) |
| Units          | Models, services, controllers, middleware, policies, gates, jobs, tasks, events, listeners, commands, pages, MCP tools | 23 factories, `make:*` generators                                             |
| HTTP           | Controllers, contracts, middleware groups, route binding, named routes, auto-REST                                      | `http/`                                                                       |
| Authorization  | Policies/gates/abilities + `permission` route option                                                                   | `auth/`, `before-handle.ts:94-102`                                            |
| Data           | Models, relations, casts, scopes, fluent helpers, migrations, factories/seeders                                        | `data/`                                                                       |
| Infrastructure | Cache/KV, storage, FTS/search, jobs + pg-boss, events/outbox, mail + adapters, MCP                                     | 19 packages                                                                   |
| UI             | Pages, layouts, islands, streaming SSR, typed navigation                                                               | `ui/`                                                                         |
| Testing        | `withApp`, `createTestClient`, `bootAppFromRoot`, DB isolation via `@kwiva/data/testing`                               | in-process                                                                    |

## Architectural gaps

### 1. Modules without a module system

Kwiva's "modules" are folders plus additive arrays. There is no import/export
visibility, no per-module provider scope, and no lifecycle boundary. NestJS's
module system buys encapsulation; Kwiva currently buys discovery. For v1 this
is acceptable **if** it is documented as a deliberate choice — not presented as
module architecture. R-08.

### 2. Plugin architecture is implicit

`AppServer.mount(plugin)` exists but is marked internal/dev-only
(`server.ts:22-26,60-63`). Elysia plugins are not an app-facing concept. A
first-party plugin contract with (name, dependencies, config, lifecycle,
isolation) would let community integrations exist without exposing engines —
but it is P2, not v1, because no such ecosystem exists yet.

### 3. Lifecycle is split across owners

- Kernel disposers run in reverse (`kernel.ts:102-106`).
- `AppServer.stop()` calls `elysia.stop()` (`server.ts:51-56`).
- `drainWaitUntil` exists but is not called anywhere (R-04).
- Jobs/workers and outbox drain have their own seams.

There is no single "shutdown the app" coordinator. For production readiness
this is a P0 gap: connection pools, pending work and file handles must close in
a defined order.

### 4. Database ownership is ambient

`configureDatabase()` writes module-level `ambient`/`ambientConfig`
(`data/src/dialect/kysely.ts:83-114`). Two apps in one process (tests!) cannot
have different databases without racing. This contradicts both the explicit
initialization principle and the no-global-state principle (R-03).

### 5. Provider adapters are correctly outside the app surface

`auth`, `mail-smtp`, `mail-resend`, `store-redis`, `jobs-pg-boss` are
config-selected; builders are internal `createX` functions
(coding standard rule 6; `definex-surface.test.ts:35-42` forbids adapter
factories). This is right and should be documented as a strength, with a
maturity note because they are all `0.0.1`.

## Recommended v1 application model

```
defineApp({ name, state, decorate, resolve, ...additive units })
   ↓ createKernel({ app, root, env, applyConfigSections, mountUnits, disposers })
AppContext { config, services, state, decorate, resolve, logger }
   ↓ bootAppFromRoot({ kernel, controllers, models, pages, ... })
AppServer { start, stop, handle, mount }
   ↓ shutdown coordinator (R-04)
   drain waitUntil → dispose kernel → stop server
```

Document this as the one standard path; all other combinations in examples are
"advanced seams". Explicitly state: **no global application singleton**, no
implicit runtime initialization, one boot seam shared by dev/test/prod.

## Cross-references

- [12-dependency-injection.md](12-dependency-injection.md)
- [16-security-and-reliability.md](16-security-and-reliability.md)
- [20-breaking-api-recommendations.md](20-breaking-api-recommendations.md)
