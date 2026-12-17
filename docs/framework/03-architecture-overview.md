# 03 — Architecture overview

## The framework in layers

Kwiva arranges itself in four layers. Dependency flows inward and upward; app
code sits on top and sees only the factory surface.

```
┌──────────────────────────────────────────────────────────────┐
│  Application  (src/config/, src/bootstrap/app.ts, src/**,      │
│                database/)                                    │
│    imports @kwivajs/* factories only                           │
├──────────────────────────────────────────────────────────────┤
│  Factories  (defineApp, defineController, defineMiddleware,  │
│              defineService, defineModel, defineMigration,    │
│              defineSeeder, definePolicy, definePage,         │
│              defineJob, defineEvent, defineTask, defineMail, │
│              defineCommand, defineMcpTool)                   │
├──────────────────────────────────────────────────────────────┤
│  Framework packages  (@kwivajs/core, config, http, data,       │
│              auth, client, ui, jobs, events, tasks, cli,     │
│              mail, storage, search, mcp)                     │
├──────────────────────────────────────────────────────────────┤
│  Sealed engines  (Elysia, Kysely, PGLite, Bun.SQL, evlog,    │
│              Eden, TanStack Query, Keyv v6, files-sdk v3,    │
│              @modelcontextprotocol/server v2, OpenWorkflow, auth core,     │
│              queue core, ...) — each imported only by its    │
│              wrapper package (ADR-0009, ADR-0018–0021).      │
│              Postgres FTS is SQL inside @kwivajs/data, not a   │
│              separate engine (ADR-0020).                     │
└──────────────────────────────────────────────────────────────┘
```

## The request lifecycle

One process serves API routes, WebSocket connections, pages, and RPC calls.
Every request travels a single pipeline in the same order
(`11-server.md#request-lifecycle`):

```
HTTP:   onRequest → onParse → onTransform → onBeforeHandle → [handler]
            → onAfterHandle → onResponse → onError → onStop

WS:     upgrade (middleware + auth) → [handler: async generator]
            → yield events / receive messages → close
```

- Elysia (ADR-0011) accepts the incoming request and hands it to the
  pipeline as a standard `Request`.
- Elysia drives `onParse` (body → typed input, validated against the route's
  Standard Schema contract) and `onTransform`
  (input → handler), giving every route typed I/O.
- Middleware wraps the handler via `onBeforeHandle`/`onAfterHandle`.
- The pipeline always resolves to a `Response`, so pages and API routes share
  the same edge behavior and error semantics.

## Typing flows end to end

A route declares its `input` and `output` schemas once. Those schemas:

1. parse and validate the body (`onParse`),
2. type the handler arguments (`onTransform`),
3. define the `posts.get` route id,
4. become the method signature `client.posts.get(id)` in `@kwivajs/client`,
5. feed the data hooks (`useList`, `useResource`, `useMutation`).

Because client and server derive from the same contract, a route change is a
compile-time error on both sides. This is the framework's defining promise
(ADR-0011, ADR-0013).

## Package topology

The package graph is strictly acyclic (ADR-0009). The current direction:

```
@kwivajs/core   ← data, http, auth, client, ui, jobs, events, mail,
                storage, mcp, workflows, cli
@kwivajs/data   ← http, mcp, cli (owns FTS config, searchAcross and reindex)
@kwivajs/events ← http
@kwivajs/http   ← auth, client, ui, mcp, cli (route + page serving)
@kwivajs/auth   ← mcp, cli
@kwivajs/client ← cli
@kwivajs/ui     ← cli
@kwivajs/jobs, @kwivajs/mail ← cli
@kwivajs/workflows ← cli, testing (workflows depends only on core)
@kwivajs/storage ← cli
@kwivajs/mcp     ← cli
@kwivajs/ui-kit  — no @kwivajs/* deps; panel, cms, auth and apps depend on it
@kwivajs/cli    (entry point)
```

Shared contracts (context types, errors, lifecycle records) live in `@kwivajs/core`
so extraction, rather than circular imports, resolves any near-cycle.

## App bootstrapping

`src/bootstrap/app.ts` calls `defineApp({ name })`. `@kwivajs/core` discovers
`src/config/*.ts` (env overrides applied), `defineApp` discovers models,
services, controllers, middleware, policies, jobs, events, tasks, commands,
and pages from their default folders (ADR-0013), then assembles: the logger
(evlog, ADR-0004),
the database (Kysely over PGLite/Bun.SQL, ADR-0010), the router (Elysia,
ADR-0011), session and
auth, pages, and jobs. The M11 config sections add the cache/KV facades
(Keyv, ADR-0019), the storage disks (files-sdk, ADR-0018), model search
(Postgres FTS, ADR-0020), and the MCP server (ADR-0021). Durable workflows are assembled through
`defineWorkflow` in `src/app/workflows/` and run by `kwiva workflows:work` over
a Postgres-backed OpenWorkflow engine sealed in `@kwivajs/workflows` (ADR-0140).
Providers derive from
config sections; execution order at runtime is always the pipeline order.

## Kernel composition

`createKernel()` (`@kwivajs/core`) is the additive composition entry point behind
both the CLI dev path and `withApp`. It loads config, applies host-injected
section initializers, discovers units, instantiates service factories, honors
`AppDefinition.state/decorate/resolve/macros`, and returns
`{ appCtx, registry, config, services, macros, dispose() }`. Package-specific
initialization is injected, so core keeps zero `@kwivajs/*` dependencies.
`bootAppFromRoot` composes through the kernel and exposes it as
`BootedRoot.kernel`; callers still decide whether to listen.

## Key invariants

- App code imports only `@kwivajs/*` (ADR-0009).
- Every public construct is a `defineX` plus a `kwiva make:` generator
  (ADR-0009).
- The model IR is frozen and additive-only; schema changes land via ADR
  amendments.
- Routes, services, and pages are all declared constructs, which makes the CLI
  able to list, test, and generate them uniformly.
