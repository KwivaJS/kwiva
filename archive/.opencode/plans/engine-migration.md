# Kwiva Engine Migration Plan — defineX-first, oRPC + Bun + Vite

## New Stack Definition

```
Kwiva = defineX        + oRPC   + Bun.serve + MikroORM + BetterAuth + Mantine
        (authoring)     (RPC)    (server)    (ORM)      (auth)      (UI kit)

        TanStack Router (routing) + Vite (dev/build/SSR) via @kwiva/vite

Supporting engines:
  evLog        — structured logging (replaces LogTape in @kwiva/core)
  pgBoss       — job queue (dev only, replaces in-memory stubs)
  FilesSDK     — file storage (replaces unstorage file operations)
  jsxEmail     — transactional email templating
  Phosphor Icons — icon set for @kwiva/ui
```

## Governing principles

1. **No HTTP framework.** Hono, Elysia, and Nitro are excluded. The server is
   `Bun.serve` plus a hand-rolled web-standards fetch dispatcher. oRPC is the
   routing + validation + composition runtime for the API layer.

2. **No API file-based route generation.** The orpc-file-router pattern is
   skipped. API routers are composed from `defineX` factories
   (`defineProcedure`, `defineController`, `defineApp`) — explicit and
   statically analyzable, not discovered from files. Pages keep the optional
   `src/pages/` convention via `@kwiva/vite`, authored in-file with
   `definePage` (the existing TanStack Router binding stays).

3. **Every app-facing construct is a `defineX` factory (ADR-0019).** Engine
   integrations are redefined by wrapping the engine behind a `defineX`
   factory; new constructs ship `defineX` + a `make:` generator.

4. **Old `compose()`/rou3 pipeline is retired.** oRPC procedures become the
   routing/validation runtime. The fetch dispatcher shrinks to:
   try oRPC prefix → auth handler → static assets → SSR catch-all.

## Engine replacement map

| Current Engine | Current Owning Package | New Engine | New Owning Package | ADR |
|---|---|---|---|---|
| `nitropack` / `h3` | `@kwiva/http` | **retired** — `Bun.serve` + web-standards dispatcher | `@kwiva/http` (redefined) | ADR-0026 |
| `rou3` (compose pipeline) | `@kwiva/http` | `@orpc/server` (procedure routing) | `@kwiva/http` (redefined) | ADR-0026 |
| `crossws` | `@kwiva/http` | Bun native WebSocket | `@kwiva/http` (redefined) | Folded into ADR-0026 |
| `unstorage` | `@kwiva/http` | `@kwiva/files` (FilesSDK) | `@kwiva/files` | ADR-0026 |
| `drizzle-orm` / `bun:sqlite` | `@kwiva/data` | `@mikro-orm/*` | `@kwiva/data` | ADR-0027 |
| Model IR (schema Field DSL) | `@kwiva/schema` | MikroORM entities (source of truth) | `@kwiva/data` + `@kwiva/schema` | IR-freeze amendment (ADR-0031) |
| `@kwiva/client` (createClient) | `@kwiva/client` | `@orpc/*` + `defineClient` (renamed) | `@kwiva/client` (rewritten) | ADR-0028 |
| `logtape` | `@kwiva/core` | `evlog` + `@orpc/evlog` | `@kwiva/core` | ADR-0030 |

## The redefined defineX surface

| Factory | Package | Redefinition |
|---|---|---|
| `defineProcedure` | http | **new** — atomic unit: valibot Standard Schema input/output + middleware + handler + meta → oRPC procedure |
| `defineController` | http | **redefined** — composes `defineProcedure`s into an oRPC router namespace (prefix, middleware, macros) |
| `defineMiddleware` | http | **redefined** — maps owned lifecycle hook semantics onto oRPC middleware |
| `defineMacro` | http | **redefined** — route-option macros expand to schemas/middleware/procedures at router build |
| `defineApp` | http | **redefined** — models + controllers + auth + ssr + providers → `compose()` dispatcher, `boot()` = `Bun.serve` |
| `defineClient` | client | **renamed from `createClient`** — isomorphic oRPC client (SSR in-process, browser via RPCLink) |
| `defineModel` | data | **redefined** — field DSL compiles to a MikroORM entity (`defineEntity` + `p`) |
| `defineMigration` | data | **new** — MikroORM migration authoring + runner |
| `defineSeeder` | data | **adapted** — runs against the MikroORM `EntityManager` |
| `defineAuth` | auth | **retained** — web-standard handler mounted in the auth slot (no Hono middleware) |
| `defineTenancy` | auth | **retained** |
| `definePage` | react | **retained** — in-file authoring shape for optional `src/pages/`; consumed by the existing TanStack Router binding |
| `defineConfig` | config | **extended** — `vite` + `server` + engines config domains |
| `defineService` | services | **new** — ADR-0019 gap, wired when the services engine swap lands |
| `defineJob` | queue | **new** — pgBoss wrapper, ADR-0019 gap |
| `defineEvent` | events | **new** — `@orpc/publisher` wrapper, ADR-0019 gap |
| `definePolicy` / `defineGate` | core | **new** — ADR-0019 gap |
| `defineMcpTool` | mcp | **new** — ADR-0019 gap |
| `defineStudioScreen` | studio | **new** — ADR-0019 gap |

## Packages affected

| Package | Change scope | Description |
|---|---|---|
| `@kwiva/http` | **Full rewrite (in place)** | Retire Nitro/h3/rou3/unstorage/crossws + the compose pipeline. Add `defineProcedure`, redefine `defineController`/`defineMiddleware`/`defineMacro`/`defineApp`. `compose()` returns a oRPC-based dispatcher; `boot()` runs `Bun.serve`. No Hono, no new package. |
| `@kwiva/data` | **Adapter swap** | Replace Drizzle adapter with MikroORM. `defineModel` compiles to entities; add `defineMigration`; adapt `defineSeeder`. |
| `@kwiva/client` | **Full rewrite** | Replace `createClient` (typed RPC from models) with `defineClient` (isomorphic oRPC client inferred from routers/contracts). |
| `@kwiva/schema` | **Major change** | Remove Field DSL + Model IR; require ADR-0031 (IR-freeze amendment). Keep Valibot + Standard Schema as the contract-schema foundation. |
| `@kwiva/react` | **Moderate change** | Data hooks use `@orpc/tanstack-query` utils; `definePage` loader context carries `defineClient`; SSR wiring stays (TanStack Router), optionally consumed via `@kwiva/vite`. |
| `@kwiva/vite` | **New package** | Vite plugin: dev SSR middleware, client/server build, optional `src/pages/` scanning → route tree, prod server-entry generator. No API route generation. |
| `@kwiva/testing` | **Moderate change** | Harness boots the oRPC dispatcher in-process; `defineFactory` builds from MikroORM entities. |
| `@kwiva/auth` | **Minor change** | Better Auth mounts as a web-standard handler in the `defineApp` auth slot (no Hono); session via request headers plugin. |
| `@kwiva/config` | **Minimal** | Add `vite` + `server` domains to `defineConfig`. |
| `@kwiva/core` | **Moderate change** | Replace LogTape with evlog; add `@orpc/evlog` handler plugin; add `definePolicy`/`defineGate`. |
| `@kwiva/cli` | **Moderate change** | Update `make:` generators for `defineProcedure`/`defineController`/`defineModel`/`defineClient` patterns. |
| `@kwiva/ui` | **Minor change** | Add Phosphor Icons. No engine changes otherwise. |
| `@kwiva/router` | **None** | No changes (core router; pages stay TanStack Router-based). |
| `@kwiva/services` | **Moderate change** | Build against new stack. Add jsxEmail + `@orpc/ai-sdk` integration + `defineService`. |
| `@kwiva/events` | **New** | `@orpc/publisher` (in-memory dev, Redis prod) + `defineEvent`. |
| `@kwiva/queue` | **New** | pgBoss (dev) + cloud queue adapters (prod) + `defineJob`. |
| `@kwiva/files` | **New** | FilesSDK wrapper for S3/R2/local storage. |
| `@kwiva/email` | **New** | jsxEmail templates + send service. |
| `@kwiva/mcp` | **New (stub → real)** | `defineMcpTool` on the new stack. |
| `@kwiva/studio` | **New (stub → real)** | `defineStudioScreen` on the new stack. |

## New ADRs required

| ADR | Title | Status |
|---|---|---|
| ADR-0026 | defineX API runtime: oRPC + Bun.serve (no HTTP framework; retires the rou3 compose pipeline) | Proposed |
| ADR-0027 | MikroORM as ORM Engine (replacing Drizzle; entities replace Model IR) | Proposed |
| ADR-0028 | oRPC as Type-Safe RPC Layer (`defineClient` replaces `createClient`) | Proposed |
| ADR-0029 | Valibot via Standard Schema for oRPC Contracts | Proposed |
| ADR-0030 | evlog as Structured Logging Engine (replacing LogTape) | Proposed |
| ADR-0031 | Amend the Model IR freeze (additive-only) to allow removal in favor of MikroORM entities | Proposed |
| ADR-0032 | `@kwiva/vite`: Vite as dev/build/SSR toolchain (optional `src/pages/` scan; no API file routes) | Proposed |

## Dependencies to add

```json
{
  "@orpc/server": "^1.x",
  "@orpc/client": "^1.x",
  "@orpc/contract": "^1.x",
  "@orpc/openapi": "^1.x",
  "@orpc/tanstack-query": "^1.x",
  "@orpc/valibot": "^1.x",
  "@orpc/publisher": "^1.x",
  "@orpc/ratelimit": "^1.x",
  "@orpc/experimental-lock": "^1.x",
  "@orpc/bun": "^1.x",
  "@orpc/evlog": "^1.x",
  "@orpc/ai-sdk": "^1.x",
  "@orpc/json-schema": "^1.x",
  "@mikro-orm/core": "^7.x",
  "@mikro-orm/postgresql": "^7.x",
  "@mikro-orm/sqlite": "^7.x",
  "@mikro-orm/cli": "^7.x",
  "@mikro-orm/seeder": "^7.x",
  "vite": "^7.x",
  "vite-plugin-singlefile": "^2.x",
  "evlog": "^1.x",
  "pgboss": "^13.x",
  "@appkit365/files-sdk": "^1.x",
  "@jsx-email/all": "^1.x",
  "phosphor-react": "^1.x"
}
```

## Dependencies to remove

```json
{
  "nitropack": "...",
  "h3": "...",
  "rou3": "...",
  "unstorage": "...",
  "crossws": "...",
  "drizzle-orm": "...",
  "drizzle-kit": "...",
  "drizzle-seed": "...",
  "logtape": "..."
}
```

> `hono`/`@hono/*` are **not** added anywhere. Any leftover reference to them in
> plan files, ADRs, or gates is stale.

## MikroORM v7 edge runtime note

MikroORM v7 supports edge runtimes (Cloudflare Workers, Deno) via:
- Pre-compiled functions (`npx mikro-orm compile`) to avoid `new Function`/`eval`
- `@mikro-orm/sql` with Kysely dialects for Bun SQLite, D1, Durable Objects
- Zero `node:` imports in runtime core
- `defineEntity` + `p` helper is the preferred entity definition style (no decorators needed)

This aligns with Kwiva's edge-first deployment targets.

## oRPC ecosystem — detailed findings

### oRPC + Bun dispatch (no Hono)

The redefined `defineApp` builds a web-standards dispatcher. oRPC is mounted
as a procedure router; auth and SSR are plain handlers; static assets are
served by `Bun.serve` or Vite.

```ts
// Server side — the fetch dispatcher inside defineApp.compose()
import { RPCHandler } from '@orpc/server/fetch'
import { OpenAPIHandler } from '@orpc/openapi/handler'
import { EvlogHandlerPlugin } from '@orpc/evlog'
import { BunRedisRateLimiter } from '@orpc/bun'

const rpcHandler = new RPCHandler(router, {
  plugins: [new EvlogHandlerPlugin(), new RateLimitHandlerPlugin(limiter)],
  interceptors: [onError((err) => logger.error(err))],
})
const openapiHandler = new OpenAPIHandler(router, {
  plugins: [new EvlogHandlerPlugin()],
})

async function dispatch(request: Request): Promise<Response> {
  const url = new URL(request.url)

  // 1. oRPC procedures (path prefix, e.g. /rpc)
  if (url.pathname === '/rpc' || url.pathname.startsWith('/rpc/')) {
    const { matched, response } = await rpcHandler.handle(request, {
      prefix: '/rpc',
      context: async () => ({ reqHeaders: request.headers }),
    })
    if (matched) return response
    return new Response(null, { status: 404 })
  }

  // 2. OpenAPI spec + UI (e.g. /api)
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    const { matched, response } = await openapiHandler.handle(request, { prefix: '/api' })
    if (matched) return response
  }

  // 3. Auth (mounted at /api/auth via defineApp.auth slot)
  if (url.pathname.startsWith('/api/auth/')) return authHandler(request)

  // 4. Static assets (prod — Bun.serve static; dev — Vite middleware)
  const staticResponse = await serveStatic(request)
  if (staticResponse) return staticResponse

  // 5. SSR catch-all
  return ssrHandler(request)
}

export const composed = Object.assign(dispatch, {
  stop: () => Promise.all(onStop),
  webSockets: wsRoutes,
})
```

`boot()` then runs:

```ts
Bun.serve({
  fetch: composed,
  websocket: composed.webSockets, // defineWebSocket routes on Bun native ws
  port: options.port ?? 3000,
})
```

### oRPC + Better Auth integration

No extra adapter package. Use the request-headers handler plugin to expose
headers, then resolve the session in a procedure middleware:

```ts
import { RequestHeadersHandlerPluginContext } from '@orpc/server/plugins'
import { ORPCError, os } from '@orpc/server'

interface ServerContext extends RequestHeadersHandlerPluginContext {}

const base = os.$context<ServerContext>()

const requireSession = base.middleware(async ({ context, next }) => {
  const session = await auth.api.getSession({ headers: context.reqHeaders ?? new Headers() })
  if (!session) throw new ORPCError('UNAUTHORIZED')
  return next({ context: { session } })
})

const protectedProcedure = base.use(requireSession)
```

Or use lazy session loading for batch requests:

```ts
const base = os.$context<{ getSession: () => Promise<Session> }>()
// session resolved at most once per request, shared across batch sub-requests
```

`defineAuth` retains its `{ handler, basePath, getSession }` contribution
shape and mounts directly in `defineApp`'s auth slot — no Hono middleware.

### oRPC + TanStack Query integration

```ts
import { createTanstackQueryUtils } from '@orpc/tanstack-query'

const orpc = createTanstackQueryUtils(client)

// Query
useQuery(orpc.planet.find.queryOptions({ input: { id: 123 } }))

// Mutation
useMutation(orpc.planet.create.mutationOptions())

// Cache invalidation
queryClient.invalidateQueries({ queryKey: orpc.planet.key() })

// Infinite query
useInfiniteQuery(orpc.planet.list.infiniteOptions({
  input: (pageParam) => ({ limit: 10, offset: pageParam }),
  initialPageParam: undefined,
  getNextPageParam: (lastPage) => lastPage.nextPageParam,
}))

// Streamed query
useQuery(orpc.streamed.streamedOptions({ input: { id: 123 } }))

// Live query
useQuery(orpc.live.liveOptions({ input: { id: 123 } }))
```

### defineClient — isomorphic oRPC client (replaces createClient)

```ts
// packages/client/src/define-client.ts
import { createRouterClient } from '@orpc/server' // in-process, SSR-safe
import { createClient as createORPCClient, RPCLink } from '@orpc/client'

export function defineClient<TRouter>(options: DefineClientOptions<TRouter>) {
  // SSR / in-process: call procedures directly, no network hop
  if (options.handler !== undefined || typeof window === 'undefined') {
    return createRouterClient(options.router, { ... })
  }
  // Browser: RPCLink over HTTP
  return createORPCClient({
    links: [new RPCLink({ url: options.baseUrl ?? '/rpc' })],
    ...(options.headers !== undefined ? { headers: options.headers } : {}),
  })
}
```

Type inference flows contract/procedure → router → `defineClient` → hooks.
No codegen, no build step.

### oRPC helpers ecosystem

| Package | Purpose | Integration |
|---|---|---|
| `@orpc/publisher` | Pub/sub with Memory/Redis/Upstash/BunRedis/Durable adapters | `@kwiva/events` — real-time events |
| `@orpc/ratelimit` | Rate limiting with Memory/Redis/Upstash/BunRedis/Cloudflare adapters | `@kwiva/http` — API rate limits |
| `@orpc/experimental-lock` | Distributed locks with Memory/Redis/Upstash/BunRedis/Durable adapters | `@kwiva/http` — idempotent operations |
| `@orpc/bun` | BunRedisPublisher, BunRedisRateLimiter, BunRedisLocker | `@kwiva/http` — Bun-native Redis |
| `@orpc/evlog` | Structured logging via EvlogHandlerPlugin + AsyncLocalStorage | `@kwiva/http` — request tracing |
| `@orpc/ai-sdk` | Turn contracts/procedures into AI SDK tools | `@kwiva/services` — AI integrations |
| `@orpc/json-schema` | Smart coercion for OpenAPI requests | `@kwiva/http` — OpenAPI handler |
| `@orpc/valibot` | ValibotToJsonSchemaConverter for OpenAPI generation | `@kwiva/http` — OpenAPI spec |

### MikroORM v7 entity definition

```ts
import { defineEntity, p } from '@mikro-orm/core'

// With class (recommended — gives named types + custom methods)
const BookSchema = defineEntity({
  name: 'Book',
  properties: {
    id: p.bigint().primary(),
    title: p.string(),
    author: () => p.manyToOne(Author),
    tags: () => p.manyToMany(BookTag),
  },
})
export class Book extends BookSchema.class {}
BookSchema.setClass(Book)

// Without class (POJO — lighter, full type inference)
export const Book = defineEntity({
  name: 'Book',
  properties: {
    id: p.bigint().primary(),
    title: p.string(),
    author: () => p.manyToOne(Author),
  },
})
export type IBook = InferEntity<typeof Book>
```

`defineModel(name, fields, options)` compiles the Kwiva field DSL onto an
entity, registers it, and returns a typed wrapper — the migration from the
Model IR story.

### evlog structured logging

```ts
import { createLoggerStorage } from '@orpc/evlog/node'

const { storage, useLogger } = createLoggerStorage()

const procedure = os.handler(async () => {
  const logger = useLogger()
  logger?.set({ user: { id: 123, name: 'John Doe' } })
  return { success: true }
})

const handler = new RPCHandler(router, {
  plugins: [new EvlogHandlerPlugin({ storage })],
})
```

### @orpc/publisher pub/sub

```ts
import { MemoryPublisher } from '@orpc/publisher/memory'
import { BunRedisPublisher } from '@orpc/bun'

const publisher = new MemoryPublisher<Events>({ resume: { enabled: true, seconds: 300 } }) // dev
const publisher = new BunRedisPublisher<Events>(redis, { resume: { enabled: true } })      // prod

const live = os.handler(async function* ({ signal, lastEventId }) {
  const iter = publisher.subscribe('something-updated', { signal, lastEventId })
  for await (const payload of iter) { yield payload }
})
```

### @orpc/ratelimit middleware

```ts
import { ratelimit, RateLimiter } from '@orpc/ratelimit'
import { BunRedisRateLimiter } from '@orpc/bun'

const limiter = new BunRedisRateLimiter(redis, { maxRequests: 10, window: 60000 })

const procedure = os
  .$context<{ ratelimiter: RateLimiter }>()
  .use(ratelimit({
    limiter: ({ context }) => context.ratelimiter,
    key: ({ context }, input) => `login:${input.email}`,
  }))
  .handler(({ input }) => ({ success: true }))
```

### @orpc/experimental-lock middleware

```ts
import { lock, Locker } from '@orpc/experimental-lock'

const procedure = os
  .$context<{ locker: Locker }>()
  .input(z.object({ id: z.string() }))
  .use(lock({
    locker: ({ context }) => context.locker,
    key: ({ context }, input) => `report:${input.id}`,
    ttl: 30_000,
    timeout: 5_000,
  }))
  .handler(async ({ input }) => generateReport(input.id))
```