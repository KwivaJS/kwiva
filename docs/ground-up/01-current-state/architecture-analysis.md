# Architecture analysis (current state)

> How the framework is actually put together: the kernel, discovery, modules,
> context, dependency handling and lifecycle. Evidence is file:line from the working tree.

## 1. The composition model (Verified)

The real boot sequence is:

```
bootstrap/app.ts        defineApp({...})            a plain record
        │
loadAppDefinition()     dynamic import + name check (core/app/load-app-definition.ts:19-48)
        │
createKernel()          config → modules → context → services → mountUnits (core/app/kernel.ts:64-127)
        │
bootApp(server, ...)    Elysia hooks + controllers + auto-REST + OpenAPI (http/server/boot.ts:38-76)
        │
server.start()          Elysia.listen → Bun.serve (http/server/server.ts:35-58)
```

`defineApp` is a pure identity factory returning a shallow copy
(`core/src/app/define-app.ts:136-139`). It does not build an application; the kernel
does. This "definition is data, runtime is separate" split is a sound foundation.

## 2. Unit discovery (Verified)

- 13 unit kinds are discovered from default folders (`core/src/app/discover.ts`,
  `define-app.ts:18-44`): models, services, controllers, middleware, policies, jobs,
  events, listeners, tasks, workflows, commands, pages, modules.
- Additive registrations on `defineApp` are merged with discovered units
  (`core/src/app/assemble-global.ts:60-76`).
- Discovery imports every file and registers every exported object/function; owning
  packages filter with an `accept` predicate (`core/src/app/discover.ts:149-169`).
  Module unit discovery passes no `accept` filter
  (`core/src/app/modules/discover-module-units.ts:36-40`), so helpers exported from a
  module unit file become units.
- Additive units are named `additive:${index}` (`assemble-global.ts:45-55`) and
  services are registered under that name (`kernel.ts:101-108`), losing the const name.

## 3. Module system (Verified)

- `src/modules/<scope>/module.ts` defines a module via `defineModule`
  (`core/src/app/modules/define-module.ts`).
- Modules mirror the global app tree; units are discovered per module and projected
  per kind (`modules/discover-modules.ts:47-92`, `discover-module-units.ts:31-42`,
  `projections.ts:109-125`).
- Collisions are checked (`modules/collisions.ts:81-87`); global units merge into
  module scopes (`modules/merge.ts:11-20`).
- Module config is nested under `config.modules.<scope>` and applied _after_ the
  main config validation (`kernel.ts:76-81`, `modules/config.ts:16-48`).
- Module context bags are merged into the app context (`modules/context.ts:17-29`).

Assessment: the module concept exists and is enforced by discovery/projection, but
there is no visibility boundary (everything discovered is globally reachable through
the registry), so a module is currently a folder-scoped naming convention plus config
namespace, not an encapsulation unit.

## 4. Kernel and services (Verified)

`Kernel` (`core/src/app/kernel.ts:52-61`) exposes `appCtx`, `registry`, `config`,
`services`, `macros`, `modules`, `dispose`.

- Services are eager factory calls: `instantiateServices` runs every
  `factory.create(appCtx)` (`core/src/app/define-service.ts:72-84`).
- `loadService` resolves by factory identity from an explicit or ambient context
  (`define-service.ts:86-134`).
- There is **no DI container**: no lazy providers, no request scope, no constructor
  injection, no overrides beyond explicit factory replacement.
- Two-phase publication problem: while services are being created, `appCtx.services`
  is still the empty object; it is populated only afterwards (`kernel.ts:84-110`).
  A service that calls `loadService` during construction fails.
- Service names are bound in a module-level `WeakMap` (`define-service.ts:32`), so two
  kernels binding the same factory under different names conflict.

## 5. Context and ambient scopes (Verified)

`AppContext` is a plain record: config, services, state, decorate, resolve, logger,
optional permissions and database (`core/src/context/context.ts:36-52`).
`RequestContext` is request + response + params + query + body + store + logger +
app context (`context.ts:64-73`).

Seven ambient `AsyncLocalStorage` scopes:
`context` (`context-als.ts`), `auth` (`auth-als.ts`), `request` (`request-als.ts`),
`batch` (`batch-als.ts`), `tenant` (`tenant-als.ts`), `transaction`
(`transaction-als.ts`), and config (`helpers/ambient.ts:17-22`).

Each `run()` enters async-context machinery. The HTTP path enters several per request
(`http/src/pipeline/before-handle.ts:203-212`).

`createContext` allocates a child logger per request and a `crypto.randomUUID()` when
no request id header exists (`context.ts:118-141`).

## 6. Lifecycle (Verified)

- Kernel init order: config → modules → module config → context bags → context →
  services → `mountUnits` → return (`kernel.ts:64-127`).
- `dispose()` runs host disposers in reverse, with no `try/catch`: one failure aborts
  the rest (`kernel.ts:121-125`).
- HTTP server adds start/stop/shutdown; `shutdown` drains `waitUntil` then stops
  (`http/src/server/server.ts:48-71`).
- The Elysia `onStop` hook is an empty stub (`http/src/server/mount.ts:50-52`).
- There is no unified application lifecycle object spanning kernel, server, database,
  queue and workers; each subsystem is coordinated by the CLI or testing package.

## 7. The HTTP integration (Verified)

`@kwivajs/http` instantiates Elysia as the server (`server/server.ts:35-37`), mounts
each route with `beforeHandle` = the full Kwiva pipeline and a wrapped handler
(`server/mount.ts:81-105`), and delegates routing, body parsing and serialization to
Elysia. Errors are mapped in a global `onError` (`mount.ts:27-49`).

Consequences:

- **Two dispatch systems** per request: Elysia's compiled router plus Kwiva's pipeline.
- Elysia is imported by six non-test modules and `getElysia` is publicly exported
  (`server/server.ts:123-127`, `server/index.ts:3`).
- Routing precedence is Elysia's, not Kwiva's (`routing/` only does URL generation).
- The WebSocket path is a second, diverging pipeline (`websocket/upgrade.ts`,
  `websocket/connection.ts`) missing `prepare`, model binding, `authorize` and
  permission checks.
- `trustProxy` is unreachable because `buildCtx` is called without the server object,
  so `ctx.ip` always falls back to proxy headers
  (`pipeline/before-handle.ts:187-197`, `pipeline/context.ts:364-381`).

## 8. Architectural assessment

### Sound foundations (RETAIN candidates)

- Definition/runtime separation (`defineX` returns data).
- Acyclic package graph with `core` as the only root.
- Folder discovery with additive escape hatches.
- Fetch-native request/response underneath.
- Standard Schema as the validation interface.
- Per-package engine sealing.

### Structural weaknesses (REDESIGN candidates)

- Dual HTTP pipeline (Elysia + Kwiva) instead of one owned dispatch.
- No real DI: an eager service bag with no scopes or overrides.
- Modules without visibility semantics.
- Seven ALS scopes entered per request.
- Process-wide cache/KV/rate-limit singletons contradicting multi-app isolation.
- No single application lifecycle owner.
- Context construction allocates ~17 closures and a `Response` per request
  (`http/src/pipeline/context.ts:287-355`, `core/src/context/context.ts:127-129`).
