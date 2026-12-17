# 01 — Executive summary

**Ship full-stack Bun apps with less plumbing.**

## Kwiva in five minutes

Kwiva is a batteries-included TypeScript application framework. One framework
serves the whole product — a typed HTTP+RPC API, business logic, persistence,
background jobs, pages, and a strongly typed client that talks to the API — all
with a single, predictable shape across every app.

It runs on Bun from first import to production. It is typed end to end: when a
route changes its input or output, the mismatch appears at compile time on the
server and in the client. It is opinionated about structure (an opinionated
application layout) and about mechanics (every public construct is a `defineX`
factory), while every underlying engine stays sealed inside a `@kwivajs/*`
wrapper so the framework can evolve beneath stable APIs.

## The core loop

1. **Declare an app.** `defineApp({ name })` in `src/bootstrap/app.ts` is the only
   wiring a developer writes — and it is two lines. Models, services,
   controllers, middleware, policies, jobs, events, tasks, commands, and
   pages are discovered from their default folders; providers and config come
   from `src/config/*.ts` (ADR-0013).
2. **Model the data.** `defineModel('post', (f) => ({ title: f.string().unique() }))`
   in `src/app/models`. Migrations and seeders are generated from it.
3. **Add business logic.** `defineService('posts', ({ context }) => ({ ...methods }))`
   in `src/app/services`. Controllers stay thin and delegate to it.
4. **Expose it.** `defineController` in `src/app/http/controllers`. Routes declare
   `{ input, output, middleware }` and are typed end to end.
5. **Consume it.** The `client` singleton from `@kwivajs/client` gives
   `client.posts.get(id)` and the
   data hooks (`useList`, `useResource`, `useMutation`, `useInfiniteList`,
   `invalidate`) — all derived from the same route contracts.
6. **Render it.** `definePage` in `src/ui/pages` composes server-rendered pages
   with the typed client, served by the same process.

## What ships in the box

- **HTTP + RPC**: the sealed HTTP engine as the server and route engine with a
  request pipeline (ADR-0011), including WebSocket support
  via `api.ws()` with async generator handlers.
- **Realtime**: WebSocket routes with typed events, presence tracking, and
  pub/sub channels; client hooks (`useWsSubscription`, `useConnectionState`)
  for subscriptions with auto-reconnect.
- **Data**: the sealed SQL layer behind `@kwivajs/data` with a framework model DSL,
  migrations, seeders, and typed fluent queries — an embedded Postgres
  for dev/test, Postgres for production (ADR-0010). Models
  declare full-text search with `search: { fields, language? }`; the migration
  DSL emits a stored `search_vector` column plus a GIN index, and
  `Post.search("term")` chains onto the typed builder (ADR-0020, ADR-0022).
- **Storage**: a sealed files engine behind `@kwivajs/storage`'s disks API —
  `storage.disk(name)` with `put`/`get`/`download`/`head`/`exists`/`delete`/
  `list`/`listAll`/`search`/`copy`/`move`/`url`/`signedUrl`/`signedUploadUrl`/
  `file`, local|memory|s3|gcs|azure|vercel-blob drivers, tenant prefixes, and
  `storage.fake()` for tests (ADR-0018).
- **Cache and KV**: a sealed key-value engine behind `@kwivajs/core`'s
  `getCache()`/`getKv()`
  facades — TTL values, tags, `invalidateTags()`, single-flight `wrap`/
  `remember`, namespaces, and tenant prefixes; memory|file(sqlite)|redis|
  postgres drivers (ADR-0019).
- **MCP**: `@kwivajs/mcp` exposes opted-in models and controllers as agent tools
  over MCP v2, with `defineMcpTool` for custom tools, per-request auth/tenant
  scope, and ability checks (ADR-0021).
- **Logging**: the sealed logging engine behind `@kwivajs/core`'s logger,
  structured and context-aware (ADR-0004).
- **Toolchain**: Bun-native dev server, build, and test runner behind
  `@kwivajs/cli`.
- **Client**: the config-built `client` singleton with typed calls, data hooks,
  and WebSocket
  subscriptions (ADR-0013); the RPC transport and query cache are sealed
  behind `@kwivajs/client` (ADR-0012).
- **UI**: `definePage` with server rendering and HMR; layouts are plain
  components in `src/ui/layouts/` (ADR-0013).
- **Auth**: sessions, `requireAuth`, policies, and `useSession`.
- **Jobs, events, tasks**: `defineJob`, `defineEvent`, `defineTask` for work
  beyond the request.
- **CLI**: the `kwiva` command — `create`, `make:*` generators, `dev`, `build`,
  `test`, `migrate`, `seed`, `task`, `route:list`, `doctor`,
  `storage:sync`, `storage:clear`, `search:reindex`, `mcp`, and
  `mcp:print-config`.

## Guiding principles

1. **App code imports only `@kwivajs/*`.** Engines are sealed internals
   (ADR-0009).
2. **Every construct is a `defineX` factory** with a matching `make:` generator
   (ADR-0009).
3. **Types flow from route definitions to the client** — the contract is written
   once (ADR-0011, ADR-0013).
4. **One layout for every app**, generated and documented consistently
   (ADR-0008).
5. **The package graph is acyclic** (ADR-0009), so building, publishing, and
   upgrading stay predictable.

## The docset map

`README.md` lists the full reading order. `03-architecture-overview.md` shows
how layers fit together; `07-feature-catalog.md` is the complete surface;
`project-structure.md` is the layout every generator emits.

## Status

The framework is past foundation and has landed the M11 data platform
(storage, cache/KV, search, MCP). Milestones run from M0 (foundation) through
M11; M12 (derivation — Panel and ui-kit) is deferred. The package set, engine
ownership, and construct surface in this docset are the implementation
contract.
