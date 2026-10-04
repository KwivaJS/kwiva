# 03 — Architecture overview

## The framework in layers

Kwiva arranges itself in four layers. Dependency flows inward and upward; app
code sits on top and sees only the factory surface.

```
┌──────────────────────────────────────────────────────────────┐
│  Application  (src/config/, bootstrap/app.ts, src/**,        │
│                database/)                                    │
│    imports @kwiva/* factories only                           │
├──────────────────────────────────────────────────────────────┤
│  Factories  (defineApp, defineController, defineMiddleware,  │
│              defineService, defineModel, defineMigration,    │
│              defineSeeder, definePolicy, definePage,         │
│              defineJob, defineEvent, defineTask, defineMail, │
│              defineCommand)                                  │
├──────────────────────────────────────────────────────────────┤
│  Framework packages  (@kwiva/core, config, http, data,       │
│              auth, client, ui, jobs, events, tasks, cli,     │
│              mail)                                           │
├──────────────────────────────────────────────────────────────┤
│  Sealed engines  (Elysia, Kysely, PGLite, Bun.SQL, evlog,    │
│              Eden, TanStack Query, auth core, ...            │
│              queue core, ...) — each imported only by its    │
│              wrapper package (ADR-0009)                      │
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
4. become the method signature `client.posts.get(id)` in `@kwiva/client`,
5. feed the data hooks (`useList`, `useResource`, `useMutation`).

Because client and server derive from the same contract, a route change is a
compile-time error on both sides. This is the framework's defining promise
(ADR-0011, ADR-0013).

## Package topology

The package graph is strictly acyclic (ADR-0009). The current direction:

```
@kwiva/core  ← config, http, data, auth, client, ui, jobs, events, tasks, cli
@kwiva/config ← everything that reads config (via core contracts)
@kwiva/data ← http, auth, jobs, tasks, cli
@kwiva/http ← auth, ui, client (route + page serving)
@kwiva/auth ← ui, client, http
@kwiva/client ← ui
@kwiva/ui ← cli
@kwiva/cli  (entry point)
@kwiva/jobs, @kwiva/events, @kwiva/tasks, @kwiva/mail ← core, data, http
```

Shared contracts (context types, errors, lifecycle records) live in `@kwiva/core`
so extraction, rather than circular imports, resolves any near-cycle.

## App bootstrapping

`bootstrap/app.ts` calls `defineApp({ name })`. `@kwiva/config` discovers
`src/config/*.ts` (env overrides applied), `defineApp` discovers models,
services, controllers, middleware, policies, jobs, events, tasks, commands,
and pages from their default folders (ADR-0013), then assembles: the logger
(evlog, ADR-0004),
the database (Kysely over PGLite/Bun.SQL, ADR-0010), the router (Elysia,
ADR-0011), session and
auth, pages, and jobs. Providers derive from config sections; execution order
at runtime is always the pipeline order.

## Key invariants

- App code imports only `@kwiva/*` (ADR-0009).
- Every public construct is a `defineX` plus a `kwiva make:` generator
  (ADR-0009).
- The model IR is frozen and additive-only; schema changes land via ADR
  amendments.
- Routes, services, and pages are all declared constructs, which makes the CLI
  able to list, test, and generate them uniformly.