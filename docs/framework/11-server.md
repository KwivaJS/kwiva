# Server

## Request lifecycle

### One pipeline for every request

Every request — RPC route, health check, or rendered page — travels the same
pipeline in the same order. Elysia (ADR-0011) accepts the incoming request
and hands it in as a standard `Request`; the pipeline always
resolves to a standard `Response`.

```
onRequest → onParse → onTransform → onBeforeHandle → [handler]
         → onAfterHandle → onResponse → onError → onStop
```

### Phases

| Phase            | Responsibility                                                                                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onRequest`      | Receive the `Request`, resolve session and request context, set up log context (request id, route id). Runs for every request, including unmatched paths.       |
| `onParse`        | Turn the body into typed input. Driven by the route's `input` contract (Standard Schema, ADR-0011): JSON body, params, and query are parsed and validated here. |
| `onTransform`    | Shape parsed input into what handlers receive: defaults, casts, and per-route normalization. Handler arguments are fully typed at this point.                   |
| `onBeforeHandle` | Middleware pre-pass: authentication, policy checks, rate limiting, caching. Middleware can short-circuit with a response (ADR-0011).                            |
| `[handler]`      | The route handler or page renderer runs and returns a result or a `Response`.                                                                                   |
| `onAfterHandle`  | Middleware post-pass and result normalization: wrap or inspect what the handler returned before serialization.                                                  |
| `onResponse`     | Serialize the result per the `output` schema, set status/headers, commit session cookie, write the response. Pages serialize to HTML here.                      |
| `onError`        | Catch anything thrown in earlier phases, normalize it to the error contract, and log it with full context. Produces the error `Response`.                       |
| `onStop`         | Always runs last: release request-scoped resources, flush request logs, finalize metrics. Runs for success and failure alike.                                   |

### Ordering guarantees

The pipeline order is the contract middleware and guards rely on:

- Middleware run in registration order (`defineApp` → controller → route), **before** guards.
- Guard `beforeHandle` runs after validation, so policies check a validated body, not raw input.
- Cache/route rules short-circuit **before** session load — public ISR pages skip auth entirely.
- Error mapping is the only code that runs after `onResponse` (span error attributes set post-response).

### Timing budget (p50 targets, example app)

Each stage is an OTel span; `kwiva dev` shows the waterfall in the dev overlay:

| Stage                         | Budget                    |
| ----------------------------- | ------------------------- |
| request → pipeline entry      | < 1ms                     |
| session + tenant resolve      | < 2ms (db/redis hit)      |
| validation                    | < 0.5ms (compiled schema) |
| handler (model list, 20 rows) | < 5ms                     |
| full API round-trip (local)   | < 15ms                    |
| SSR shell (stream start)      | < 50ms                    |

These are p50 targets for the example app, not hard guarantees — they set the
performance floor each route must not silently drift past.

### Middleware nesting

Middleware registered through `defineMiddleware` wraps the handler:

```
onRequest → onParse → onTransform
   auth.onBefore → requireUser → next() → ... → auth.onAfter
   → onResponse → onStop
```

`next(value)` proceeds and carries a value (for example, the resolved user) that
handlers read from the request context. Short-circuiting is done by returning a
`Response` from a middleware without calling `next`.

### Errors

Any throw in any phase reaches `onError`, which:

1. maps framework and engine errors to typed errors (`KwivaError` and
   error kinds below),
2. attaches request id, route id, and session info,
3. returns one consistent error `Response` shape (`#api-design`),
4. never leaks internal detail to clients while logging the full picture
   through `@kwivajs/core`'s logger (ADR-0004).

Validation failures produced in `onParse` are first-class: the error carries
field-level messages in the response body.

### Pages and API routes converge

Pages and RPC routes share `onRequest`, `onError`, and `onStop`; they differ
only in `onParse`/`onTransform` (input schema for routes, route/params for
pages) and in `onResponse` (JSON result vs rendered HTML). Shared phases mean
session handling, logging, and error semantics are identical everywhere.

### Lifecycle across the process

The pipeline is per-request. Process-level events — boot, ready, shutdown,
worker dispatch, job execution — are separate hooks hosted by `defineApp` and
the CLI (`kwiva dev` restarts on server-file changes).

### Background work after response

- `afterResponse(task)` (from `@kwivajs/core`) runs work after the handler
  resolves. The HTTP pipeline opens the scope with `runWithAfterResponse`, so
  queued listeners, `dispatchAfterResponse`, and transaction-aware dispatch
  settle without extending the response.
- Outside an HTTP scope, `afterResponse` falls back to the next microtask
  (fire-and-forget; failures are logged).
- `waitUntil` runs post-response tasks on the worker that served the request,
  exposed as `ctx.waitUntil(promise)`. Use it for fire-and-forget work that
  must not extend the response: cache warming, webhooks, audit writes.

```ts
api.post("/posts", {
  handler: (ctx) => {
    const post = PostsService.create(ctx.input.body);
    ctx.waitUntil(notifyWebhooks(post)); // settles after the response is sent
    return post;
  },
});
```

## Routing

### Controllers

Controllers group routes under one signature (ADR-0007). **Const names must end
with `Controller` suffix:**

```ts
const PostsController = defineController(options);
```

- The `const` name **is** the controller identity — no string name argument.
- `options.prefix` sets a path prefix for the whole controller.
- `options.middleware` runs before every route in the controller.
- `options.routes(api)` declares the routes.

```ts
const PostsController = defineController({
  prefix: "/posts",
  middleware: [requireAuthMiddleware],
  routes: (api) => {
    api.get("/:id", getPost);
    api.post("/:id/comments", {
      input: createCommentInput,
      handler: createComment,
    });
  },
});
```

### The route builder

The builder exposes one method per HTTP verb (ADR-0007):

| Verb   | Builder method            |
| ------ | ------------------------- |
| GET    | `api.get(path, route)`    |
| POST   | `api.post(path, route)`   |
| PUT    | `api.put(path, route)`    |
| PATCH  | `api.patch(path, route)`  |
| DELETE | `api.delete(path, route)` |
| QUERY  | `api.query(path, route)`  |

`QUERY` is the safe, body-carrying query method: put query criteria in the
request body and advertise the accepted media types with `Accept-Query`
(`appendAcceptQuery`). `requireQueryContentType(request, accepted)` returns the
matched base media type and rejects a missing (400), malformed (422) or
unsupported (415, with `Accept-Query`) content type. `QUERY` routes are omitted
from the OpenAPI document because OpenAPI 3.1 has no path-item field for them.

Each call takes a path and a `route`, where a route is either a handler or a
route-options object:

```ts
// handler only
api.get("/:id", getPost);

// route options: schemas, middleware, handler
api.post("/", {
  input: createPostInput,
  output: postView,
  middleware: [validateCsrf],
  handler: createPost,
});
```

`input` and `output` are contracts; they drive parse and serialization
(`#request-lifecycle`) and type the client call end to end
(ADR-0011, ADR-0006).

### Request/response contracts

`defineContract` bundles a route's request and response in one reusable,
typed unit (ADR-0015) — the analogue of Laravel's FormRequest plus API
Resource, and of NestJS DTOs:

```ts
const createPost = defineContract({
  request: {
    body: v.object({ title: v.pipe(v.string(), v.minLength(1)) }),
    authorize: (ctx) => ctx.user !== null,
  },
  response: { schema: postView, status: 201 },
});

api.post("/", { contract: createPost, handler: createPostHandler });
```

- `request` — sectioned schemas (`body`, `query`, `params`, `headers`,
  `cookie`), every declared section validated by the pipeline;
  `authorize` runs after middleware and rejects with `FORBIDDEN`;
  `prepare` normalizes raw input before validation.
- `response` — `schema` validates the handler result; `transform` maps
  domain objects to the wire shape first; `status` sets the success status
  (raw `Response` returns and SSE streams bypass the contract).
- Handlers receive typed `ctx.input` inferred from the contract; raw
  `input`/`output` schemas keep working untyped (backward compatible).
- Contracts live in `src/app/http/contracts/` and are imported by
  controllers — plain modules, not discovered units.

### Deriving contract variants

`partial`, `pick`, `omit`, and `merge` derive a contract from another one
without restating its sections (ADR-0015; `partialOf`/`pickOf`/`omitOf`/
`mergeOf` are aliases):

```ts
const updatePost = partial(createPost); // every section optional
const showPost = pick(createPost, { params: true, body: ["title"] });
const publicPost = omit(createPost, { body: ["secret"], cookie: true });
const upsertPost = merge(createPost, { params: v.object({ id: v.string() }) });
```

Key lists accept dot paths (`"profile.email"`) for nested objects. Derivation
works on Valibot object schemas and plain object shapes
(`{ title: v.string() }`) and returns a normal contract (`splitInput`, typed
handlers and OpenAPI keep working); any other Standard Schema throws
`ValidationError`. The response schema is only replaced when you pass one
explicitly: `partial(createPost, { output: postPatch })`.

### Paths and parameters

Paths use `:param` segments. Every declared `input` section is validated,
and the parsed values reach the handler on `ctx.input`:

```ts
const showPost = defineContract({
  request: { params: v.object({ id: v.string() }) },
  response: { schema: postView, transform: (row) => viewOf(row) },
});

api.get("/:id", {
  contract: showPost,
  handler: (ctx) => ctx.input.params.id, // string — no cast
});
```

Route params also infer from the path template: `/:id` types
`ctx.params.id` as `string` even without a `params` schema, and an explicit
schema overrides the template (including coercions via `v.transform`).

### Route ids

Every route has a route id: `ControllerName.verb`. `PostsController.get`,
`PostsController.create`, `PostsController.addComment` here. Route ids:

- name the typed client method (`client.PostsController.addComment`),
- label requests in logs and metrics,
- are listed by `kwiva route:list`,
- disambiguate pages and RPC in routing.

Verbs for route ids derive from the builder method and the final path segment,
so IDs are stable and predictable:

| Builder        | Path                           | Route id verb                                                         |
| -------------- | ------------------------------ | --------------------------------------------------------------------- |
| `get`          | `/`                            | `list`                                                                |
| `get`          | `/:id` (or any trailing param) | `get`                                                                 |
| `post`         | `/`                            | `create`                                                              |
| `patch`, `put` | `/:id`                         | `update`                                                              |
| `delete`       | `/:id`                         | `remove`                                                              |
| any            | any other static segment       | verb prefix + PascalCase segment (`post` + `/comment` → `addComment`) |

Verb prefixes: `get` → `get`, `post` → `add`, `patch`/`put` → `update`,
`delete` → `remove`. `PostsController.get`, `PostsController.create`, and
`PostsController.addComment` follow from this table; custom action names
come from the path, never from a string argument.

### Prefix, middleware, and resolution order

Resolution happens at registration: an incoming path matches a controller
`prefix`, then a route path; both must fit. Controller middleware runs before
route middleware, which runs before the handler (confirmed in output of
`kwiva route:list`). Prefix and middleware are visible at the top of the
controller file (ADR-0007).

### Route model binding

Params resolve to model records before hooks and the handler run:

```ts
api.get("/posts/:post", {
  bind: { post: Post },
  handler: async (ctx) => ({ post: ctx.bound.post }),
});
```

- `bind` maps a param name to a model exposing `find(id)`; records land on
  `ctx.bound` (the raw string stays in `ctx.params`).
- Binding runs **after middleware** (so auth/tenancy are established) and
  **before contract authorization**, hooks, and the handler.
- A null/missing record short-circuits with a `NOT_FOUND` 404 in the error
  contract. Params without a binding are untouched.

### Route groups

`api.group()` nests prefix, middleware, bindings, and a name prefix; groups
compose:

```ts
api.group(
  { prefix: "/admin", name: "admin", middleware: [AuthMiddleware] },
  (admin) => {
    admin.get("/users/:user", { bind: { user: User }, handler: showUser });
  }
);
// path: /admin/users/:user · route id: admin.UsersController.get
```

Group `name` prefixes every route id inside it; a route-level `name` replaces
the derived verb (`api.get("/health", { name: "health", handler })`).

### Named routes and URL generation

`routeUrl()` reverses a manifest entry (route id or explicit name) into a path,
filling `:param` segments and moving leftover params into the query string:

```ts
import { routeUrl } from "@kwivajs/http";

const manifest = bootApp(server, { ... });
routeUrl(manifest, "admin.UsersController.get", { user: 7 }); // /admin/users/7
routeUrl(manifest, "health", {}, { origin: "https://app.test" }); // absolute
```

Unknown names throw; missing required params throw before a URL is produced.

### URL style

Routes read like REST paths (`/posts`, `/posts/:id`, `/posts/:id/comments`) but
are transport-agnostic: the framework exposes them as the RPC surface the client
calls. Route ids, not URL guessing, are the contract apps build on
(`#api-design`).

### WebSocket routes

WebSocket routes use `api.ws(path, handler)` on the same builder that declares
HTTP routes (ADR-0011: Elysia `.ws()` over Bun native WS; the client link is
ADR-0012):

```ts
const ChatController = defineController({
  prefix: "/chat",
  routes: (api) => {
    api.ws("/:roomId", {
      input: v.object({ roomId: v.string() }),
      handler: async function* ({ input, session }) {
        if (!session.user) throw new ForbiddenError();

        // Server → client: yield events to the connected client
        yield { type: "joined", user: session.user.name };

        // Client → server: messages arrive as the iterator yields
        // The framework handles WS plumbing; the handler is an async iterator
      },
    });
  },
});
```

The handler is an **async generator**. It yields values to the client (server →
client stream) and receives client messages through the iterator protocol. The
`input` schema validates the WebSocket upgrade request (query, params, headers);
the handler receives a typed context identical to HTTP routes.

#### Auth on WebSocket

Middleware and auth run during the HTTP upgrade handshake. The session is
resolved before the handler starts, so `session` and `user` are available in
the handler context:

```ts
api.ws("/feed", {
  middleware: [requireAuth], // runs on upgrade
  handler: async function* ({ session }) {
    yield { type: "welcome", user: session.user.name };
  },
});
```

If middleware short-circuits (no session), the upgrade is rejected with the
standard error response.

#### Presence tracking

The framework provides a presence primitive for join/leave tracking on WebSocket
connections:

```ts
import { presence } from "@kwivajs/http";

const room = presence("chat:{roomId}")
  .onJoin(({ user, roomId }) => broadcast(roomId, { type: "join", user }))
  .onLeave(({ user, roomId }) => broadcast(roomId, { type: "leave", user }));

api.ws("/:roomId", {
  middleware: [requireAuth],
  handler: async function* ({ input, session, presence }) {
    await presence.join(input.roomId, session.user);

    yield { type: "members", members: await presence.members(input.roomId) };

    // Cleanup runs when the client disconnects
    return () => presence.leave(input.roomId, session.user);
  },
});
```

Joins made through the connection handle are tracked: when the socket
closes, the connection auto-leaves every room it joined (idempotent with
an explicit `leave`). `try/finally` inside the handler runs on disconnect
as well.

#### Broadcast and channels

For pub/sub patterns where multiple clients subscribe to a shared stream:

```ts
import { channel, broadcast } from "@kwivajs/http";

const posts = channel("posts").policy(({ session }) => session.user !== null);

api.ws("/feed", {
  handler: async function* ({ channel }) {
    // Subscribe this connection to the 'posts' channel
    yield* channel.subscribe("posts");
  },
});

// Server-side emit (from services, jobs, or other controllers)
broadcast("posts", { type: "created", post });
```

#### Client consumption

The typed client connects over WebSocket and exposes subscription hooks.
WebSocket options live in the `client` config section (ADR-0013):

```ts
// src/config/client.ts
export default defineConfig({
  baseUrl: "http://localhost:3000",
  websocket: { url: "ws://localhost:3000" },
});

// RPC call over WS — the singleton
import { client } from "@kwivajs/client";
const result = await client.Chat.send({ body: { text: "hello" } });
```

React hooks for subscriptions:

```tsx
import { useWsSubscription, useConnectionState } from "@kwivajs/client";

function ChatRoom({ roomId }: { roomId: string }) {
  const { status } = useConnectionState(client);
  const { data: event } = useWsSubscription(client, (rpc, signal) =>
    rpc.Chat.feed({ params: { roomId } }, { signal })
  );

  return <p>{event?.type === "message" ? event.text : "Connected"}</p>;
}
```

The hook handles reconnection, abort teardown, and error surfacing automatically.

### Guards, macros, state

#### Guards

Guards apply middleware, schemas, and hooks to a group of routes. They nest
and compose:

```ts
const Admin = defineController({
  routes: (api) =>
    api.guard(
      {
        middleware: ["auth"],
        beforeHandle: ({ session }) => {
          if (session.user?.role !== "admin") return error("FORBIDDEN");
        },
      },
      (g) => ({
        users: g.get("/users", listUsers),
        settings: g.get("/settings", getSettings),
      })
    ),
});
```

Everything inside the guard scope inherits its middleware, `beforeHandle`,
`afterHandle`, and schemas. Inner scopes accumulate onto outer ones.

#### Macros

Macros are reusable route-level keys declared in `defineApp`. They type-check
against the route builder:

```ts
defineApp({
  macros: {
    auth: (required: boolean, { beforeHandle }) => {
      if (required) beforeHandle.push(requireAuth);
    },
    cache: (seconds: number, { afterHandle }) => {
      afterHandle.push(setCache(seconds));
    },
  },
});

// Per-route usage
api.get("/:id", handler, { auth: true, cache: 60 });
```

#### State, decoration, resolution

App-level typed context injection:

```ts
defineApp({
  state: { startTime: Date.now() }, // app-wide mutable store types
  decorate: { client: createClient() }, // singletons, available on ctx
  resolve: [
    ["tenant", async ({ headers }) => resolveTenant(headers)],
    ["logger", ({ store }) => logger.child({ requestId: store.requestId })],
  ],
});
```

Handlers see `ctx.tenant`, `ctx.logger` with correct types. State is
request-scoped; decorations are app-scoped singletons; resolution runs
per-request.

## Middleware and auth

### defineMiddleware

Middleware wraps the request pipeline (`#request-lifecycle`, phases
`onBeforeHandle`/`onAfterHandle`). It is declared with a handler directly.
**Const names must end with `Middleware` suffix:**

```ts
const AuthMiddleware = defineMiddleware(async (ctx, next) => {
  const user = await resolveUser(ctx);
  if (!user) return ctx.redirect("/login"); // short-circuit
  return next({
    ...ctx,
    user, // value carried downstream
  });
});
```

Rules:

- `next(ctx)` proceeds; the returned context (or a value) reaches the handler
  and later middleware.
- Returning a `Response` from a middleware short-circuits the rest of the
  pipeline (auth redirects, rate limits, maintenance flaps).
- Middleware registers app-wide through `defineApp`, per controller via
  `options.middleware`, or per route via `route.middleware`
  (`#routing`).

### Middleware groups

Group middleware once and reference it by name — from the controller or from
`bootApp`/`defineApp` scope:

```ts
defineController({
  middleware: ["web", "tenant"],             // resolved at boot
  middlewareGroups: { web: [CorsMiddleware] }, // or inline on the controller
  routes: (api) => { ... },
});

bootApp(server, { middlewareGroups: { tenant: [TenantMiddleware] }, ... });
```

String refs expand at boot (after macros); unknown names throw. Order stays
app → controller → route → handler.

### Built-in middleware

- `cors({ origin, methods, headers, credentials, maxAge })` — sets
  `Access-Control-*` headers; a preflight (`OPTIONS`) mounts automatically for
  paths carrying it and returns `204`.
- `csrf({ cookie, header, field, exempt })` — double-submit cookie: a token is
  issued on safe requests and must echo in `x-csrf-token` (or body/query) for
  unsafe methods; mismatches are `FORBIDDEN`.
- `rateLimit({ max, windowMs, key })` — fixed-window per client (`ctx.ip`);
  sets `X-RateLimit-*`, returns `429` with `Retry-After` when exhausted.
  In-memory per process (use a shared store for multi-instance deployments).
- `secureHeaders(options?)` — HSTS, `X-Content-Type-Options`,
  `X-Frame-Options` (DENY by default), `Referrer-Policy` and
  `Permissions-Policy`; each header can be overridden or disabled with `false`.
- `csp({ directives, nonce })` — serializes camelCase or kebab-case
  `Content-Security-Policy` directives. `nonce` may be a fixed string, a
  resolver, or `true` for a per-request nonce; `cspNonceFor(ctx)` reads it in
  the renderer so inline scripts carry the same value.
- `compress({ threshold, types })` — negotiates `Accept-Encoding` with
  `negotiator` and gzip/deflate-encodes string and byte bodies above the
  threshold; sets `Vary: Accept-Encoding` and skips SSE/streams.
- `apiVersioning({ versions, defaultVersion })` — resolves the API version
  from `/api/v2` → `application/vnd.kwiva.v2+json` → `X-API-Version` →
  default; unknown explicit versions are `400`. `apiVersion(ctx)` reads it,
  deprecated entries add `Deprecation`/`Sunset`, and `versionedGroup()` mounts
  versioned groups.
- `signed({ secret })` / `signedUrl(path, params, { secret, expires })` —
  HMAC-SHA256 over method + path + expiry + selected params; query
  (`expires`, `signature`) or header (`x-kwiva-signature`) form; tamper and
  expiry are one `403`.
- `idempotency({ ttl, lockTtl, waitMs })` — `Idempotency-Key` scoped by actor
  - method + route; replays stored responses, `409` while in flight (cache
    lock), `422` on a different fingerprint; 24 h default TTL.
- `webhook(url, payload, { secret, event })` /
  `verifyWebhook(ctx, { secret, tolerance })` / `rawBody({ maxBytes })` —
  signed outbound webhooks with a dispatcher seam, inbound verification over
  the captured wire bytes (1 MiB cap), ordinary routes unchanged.
- `maintenance({ store, allow, retryAfter, internalSecret })` — `503` with
  `Retry-After`, JSON/HTML by Accept, bypassing health probes, Panel,
  configured IPs/CIDRs and signed internal calls. CLI: `kwiva down`, `up`,
  `maintenance:status`.

`server.trustProxy` honours forwarded headers; `server.trustedProxies` takes a
CIDR list and resolves the client address through the trusted hops.

Additional exported middleware:

- `requestId({ header, generate })` — reuses or generates an id, echoes it,
  and exposes it as `ctx.requestId`.
- `timeout(ms, { status })` — races the handler and returns `504` by default.
- `trailingSlash({ mode: "trim" | "add", status })` — redirects to the
  normalized path, preserving the query.
- `ipRestriction({ allow, deny })` — CIDR allow/deny lists (`ipaddr.js`).
- `serverTiming()` + `timingFor(ctx)` — records named durations and stages a
  `Server-Timing` header.
- `earlyHints(links)` — stages `Link: <url>; rel=preload` hints.
- `basicAuth({ verify } | { users })` — HTTP Basic authentication.

JSON-RPC and request utilities share the same barrel: `jsonRpc({ methods })`
serves JSON-RPC 2.0 (single and batch requests, notifications and the standard
error codes); `setChunkedCookie`/`getChunkedCookie`/`deleteChunkedCookie` split
oversized cookies into ~4 KB chunks; `requestFingerprint(ctx)` hashes the
client address, method, path and user agent for abuse checks.

### Request and response helpers

`ctx` carries response-building helpers, so handlers need no engine imports:

```ts
api.get("/posts/:id", async (ctx) => {
  ctx.header("cache-control", "max-age=60");
  return ctx.json({ id: ctx.params.id }, { status: 200 });
});
```

| Helper                                            | Effect                                                                                                              |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `ctx.header(name, value)` / `ctx.setHeaders({…})` | stage response headers (applied by the pipeline finalizer, including on `Response` results and `afterHandle` hooks) |
| `ctx.json(data, init?)`                           | JSON `Response`                                                                                                     |
| `ctx.text(body, init?)`                           | `text/plain` `Response`                                                                                             |
| `ctx.html(body, init?)`                           | `text/html; charset=utf-8` `Response`                                                                               |
| `ctx.noContent()`                                 | `204` `Response`                                                                                                    |
| `ctx.redirect(path, status?)`                     | redirect `Response`                                                                                                 |
| `ctx.ip`                                          | client address (`x-forwarded-for` / `x-real-ip`)                                                                    |

#### Query values and services

`ctx.query` is the **raw** query bag typed as `QueryValues` (`string |
string[]`, ADR-0139). The pinned Elysia beta currently keeps only the last
value of a repeated key, so narrow before treating a value as a single string;
the type also accommodates adapters that surface every value as an array.
`ctx.input.query` is different: it holds the values
parsed by the route's Standard Schema and is typed `Record<string, unknown>`
because a schema may produce any type.

The request context has no `services` member. Use `loadService(Factory)` or
`ctx.context.services` for boot singletons; a `defineListener` handler receives
the app context as `ctx.ctx`. Resolvers declared in `defineApp({ resolve })`
install their values on the request context as `ctx.<name>` (ADR-0138).

### Middleware order

Registration order is execution order across all three nesting levels:

```
app middleware → controller middleware → route middleware → handler
```

Per-route middleware is authored in the same file as the route, so policy and
auth reads stay local to the code that needs them.

### Sessions

A session is the authenticated state attached to a request, resolved in
`onRequest` and committed in `onResponse`. Sessions travel in a signed,
httpOnly cookie (`<sessionId>.<hmac>`, HMAC-SHA256); `commitSession` and
`destroySessionCookie` return `Set-Cookie` header strings for handlers to
apply — middleware never auto-commits:

```ts
api.get("/me", {
  middleware: [requireAuth({ secret, store, users })],
  handler: (ctx) => ctx.user,
});
```

Unset options fall back to the `auth` config section (`src/config/auth.ts`,
validated). `ctx.session` and `ctx.user` start null on every request; if
authentication is required and absent, `requireAuth` short-circuits to the
standard unauthorized error.

#### Session rotation

`rotateSession(oldId, options)` swaps the session id (fixation protection —
Laravel `Session::regenerate`): a fresh record for the same user is created
and the old one deleted. The remember flag carries over unless overridden.
`login` rotates automatically when handed a previous session id.

#### Remember-me

Remember-me is a long-lived session (365-day default) committed under a
separate cookie (`kwiva_remember`) via `commitRememberCookie`; `getSession`
falls back to it when the session cookie is absent, and `logout` clears both
(`destroyRememberCookie`). `honorRemember: false` stops honoring outstanding
remember cookies without touching the store. The record carries
`remember: true` (`Session.remember`, additive).

### requireAuth, guestOnly, and useSession

- `requireAuth(options)` — a ready-made middleware that attaches the
  authenticated session and user (`ctx.session`, `ctx.user`) and
  short-circuits to `UNAUTHORIZED` otherwise. Applied per controller or per
  route; `options` (`secret`, `store`, `users`, `policies`) fall back to the
  `auth` config section where unset. Without a user store, `ctx.user` is the
  minimal `{ id }`. Downstream runs inside the ambient auth scope, and
  `ctx.can(ability, resource?)` is attached as a bound closure.
- `guestOnly(options)` — the inverse: anonymous requests proceed (null
  session/user attached for uniform downstream code, still inside an auth
  scope); authenticated requests short-circuit to `redirectTo` (page flows)
  or the typed `CONFLICT` error (API calls). Stale sessions (unknown user id)
  proceed as anonymous.
- `useSession()` — the client-side hook that reads the session for UI code
  (`{ session, user, isLoading, refresh }`, cookies included); it pairs with
  the session endpoint (`GET /session` → `{ user, session }`, else 401).

### Login, logout, and register endpoints

`createAuthController(options)` mounts the Fortify-style suite
(`POST /auth/login`, `POST /auth/logout` behind `requireAuth`,
`POST /auth/register`); it pairs with `sessionController` (`GET /session`):

- **Login** — `attempt({ email, password, remember? })` orchestrates
  rate-limit → resolve → verify → session. Failures are uniform (`invalid`
  never reveals whether the email or password was wrong); lockout returns
  `429`. Success returns `{ user, session }` with `Set-Cookie` headers
  (plus the remember cookie when requested). Rate window defaults to 5
  attempts / 60s per IP+email (`auth.rateLimit.login`, `X-Forwarded-For`
  aware).
- **Logout** — destroys the record and clears both cookies.
- **Register** — requires `auth.register.createUser` (the app persists the
  user; the framework hashes the password with scrypt into
  `user.password`, 8-char minimum default). Success auto-logs-in (201);
  unconfigured registration answers `INTERNAL`; duplicate emails should
  throw `KwivaError("CONFLICT", …)` from the hook.

### Policies

Authorization rules live in `definePolicy` (resource-scoped) instead of inline
checks, keeping permission logic reviewable in one file per resource.
**Const names must end with `Policy` suffix:**

```ts
const PostPolicy = definePolicy({
  manage: (user, post) => user.id === post.author.id,
  view: () => true,
});
```

Policies are referenced from services and routes (`#api-design`)
and are testable directly. Middleware combos like `can('manage', post)` keep
request-time checks thin. Absent users reach the rule (Laravel `?User`):
guest-aware rules decide, e.g. `(user) => user === null || …`. A `before`
hook runs first and may short-circuit — `true`/`false` win, `null` falls
through to the rule (super-admin bypass lives here):

```ts
const PostPolicy = definePolicy(
  { update: (user, post) => post.authorId === user.id },
  { before: (user) => (user?.role === "admin" ? true : null) }
);
```

`before` is a reserved key — no ability may be named `before`.

#### Ability naming

Every ability is `{resource}.{action}` where action is one of
`read | create | update | delete`, plus custom abilities that come from
controller actions (`publish`, `archive`, …) — the route manifest registers
them. This is the single naming scheme used everywhere an ability is
checked: routes, gates, channels, and client code.

```ts
const PostPolicy = definePolicy({
  read: () => true,
  create: (user) => user.id != null,
  update: (user, post) => post.authorId === user.id,
  delete: (user, post) => post.authorId === user.id,
  publish: (user) => user.role === "editor",
});
```

#### Checking abilities

```ts
ctx.can("posts.publish"); // resource-less ability check
ctx.can("posts.update", post); // resource check
await authorize("posts.update", post); // throws ForbiddenError
authorize(PostPolicy, user, "update", post); // explicit form
authorizeGate(onlyEditors, user); // gate form (throws ForbiddenError)

// client
const canPublish = useCan("posts.publish");
```

Two call styles everywhere: explicit (policy object first) and ambient
(`"{resource}.{action}"`, resolved from the ambient scope the `requireAuth`
pipeline establishes — `runWithAuth` for seeders/tasks, the default registry
otherwise). `authorize` throws `ForbiddenError` (the pipeline maps it to
403); `useCan` reads the server-seeded ability map (`usePage().can` in M4),
fail-closed.

`whereCan('posts.update')` scopes a result set by the policy
(query-level filtering, applied per row).

#### Enforcement points

| Surface                | Rule                                                |
| ---------------------- | --------------------------------------------------- |
| Generated model routes | `{permission}.{action}` checked in `onBeforeHandle` |
| Controller routes      | `permission` option → policy                        |
| Channels               | subscribe policy                                    |
| Seeders/tasks          | explicit `authorize()` calls                        |

#### Roles vs policies

Roles are data (`users.role` enum, org membership); policies interpret them.
App code never checks roles directly — always `can(...)` so a role change
updates in one place (the policy), not across the codebase.

### Gates

One-off abilities — composable single-purpose checks that don't warrant a
full policy file. **Const names follow the `Gate` suffix:**

```ts
// src/app/policies/gates.ts
import { defineGate } from "@kwivajs/auth";

export const onlyEditors = defineGate((user) => user.role === "editor");
export const tenantOwner = defineGate(
  (user, tenant) => tenant.ownerId === user.id
);
```

Use on routes and pages with `gate: onlyEditors`. Gates compose with policies:
a policy decides what a resource allows, a gate decides a narrower
precondition. Gates are functions branded `kind: "gate"` (frozen); check
with `checkGate(gate, user, resource?)`, enforce with
`authorizeGate(gate, user, resource?)`. Gates receive the possibly-absent
user, so guest gates (`(user) => user === null`) work; checks that assume a
user fail closed.

### Auth providers

The auth config section (`src/config/auth.ts`) configures identity as
`AuthConfig` (ADR-0141). Better Auth is the sole engine and stays sealed
inside `@kwivajs/auth`:

```ts
export default defineConfig<AuthConfig>({
  env: { secret: "BETTER_AUTH_SECRET" },
  providers: [
    emailPassword({ minPasswordLength: 8 }),
    magicLink({ expiresIn: 300 }),
    oauth("github", { scope: ["read:user"] }),
  ],
  plugins: [plugin("organization", { creatorRole: "owner" })],
});
```

- `providers` are login methods, each owning its options; `oauth()`
  credentials are env var names (`GITHUB_CLIENT_ID` by default).
- `plugins` are capabilities (`admin`, `organization`, `twoFactor`, billing).
- `session`, `rateLimit`, `advanced`, `user`, `account`, `verification` and
  the rest are typed sections with defaults from `resolveAuthDefaults()`.
- `driver` and `baseURL` are gone; the engine reads `BETTER_AUTH_URL`.

`loadConfig` validates the section via `validateAuthConfig` (unknown keys,
removed keys, duplicate providers, insecure production cookies and
test-only switches are rejected). Sessions, password hashing and verification
flows surface as framework APIs only, sealed inside `@kwivajs/auth`.

## Outbound HTTP client

`http()` in `@kwivajs/http` is the framework's outbound client, backed by the
sealed `ofetch` engine. Framework code (webhook notifications) and app code use
it through the same `@kwivajs/*` import.

```ts
import { http } from "@kwivajs/http";

const user = await http("https://api.example.com/users/1")
  .withToken(token)
  .timeout(5_000)
  .retry(3, { backoffMs: 200 })
  .throw()
  .json<User>();

const text = await http("https://api.example.com/ping").get().text();
```

- Non-2xx responses are returned by default; `.throw()` raises `HttpError`
  with the status and parsed data.
- `retry(n, { backoffMs, jitter, when })` retries 5xx and network failures by
  default, never 4xx.
- Pending request: `get/post/put/patch/delete/head`, `withHeaders`,
  `withToken`, `timeout`, `retry`, `throw`, `raw`, `json<T>()`, `text()`.
- Fakes: `http.fake(handler)`, `http.assertSent(predicate)`,
  `http.assertSentCount(n)`, `http.assertNothingSent()`, `http.restore()`.
- `serverFetch(path, init)` calls the app's own routes in-process (installed
  during boot); it throws `KwivaError("CAPABILITY")` outside a booted app.

## API design

### The contract-first route

Every route declares its contract (`input`, `output`, optional `middleware`)
as a Standard Schema route contract (ADR-0011). The contract is the single
source for parsing, validation,
typing, and the client call:

```ts
api.post("/posts", {
  input: createPostInput,
  output: postView,
  handler: createPost,
});
```

`createPostInput` declares params, query, and body; `postView` declares the
result. Both flow to the client unchanged (ADR-0006).

### Route ids are the contract

Apps build on route ids (`Posts.create`), not URL guessing. Route ids:

- label the typed client method (`client.Posts.create`),
- identify requests in logs and metrics,
- feed `kwiva route:list`,
- give pages and RPC a shared naming scheme.

### Error model

All failures settle on the same error shape:

```ts
{
  error: {
    code: 'VALIDATION' | 'UNAUTHENTICATED' | 'UNAUTHORIZED' | 'NOT_FOUND' |
          'CONFLICT' | 'RATE_LIMITED' | 'INTERNAL',
    message: string,
    requestId: string,
    fields?: Record<string, string[]>,   // validation errors
    retryAfter?: number,                  // rate limits
  }
}
```

Mapping happens in `onError` (`#request-lifecycle`). Handlers raise
intent via `KwivaError` with a code and message; framework and engine failures
translate to `INTERNAL` while logging full context (ADR-0004).

### Input conventions

- `params` — path parameters, declared per route.
- `query` — query string, parsed and validated.
- `body` — JSON body, parsed and validated.
- `input` lets each route declare the subset it needs; defaults and casts apply
  in `onTransform`.

### Output conventions

- Results serialize through the route's `output` schema in `onResponse`.
- List results support the shared pagination envelope: `{ items, total, page }`.
- Mutating routes return the created/updated resource; `delete` returns the
  affected entity or an acknowledgment object.

### Pagination

List routes follow one envelope (ADR-0006 hooks rely on it):

```ts
api.get("/posts", {
  input: { query: listQuerySchema }, // page, perPage
  output: listEnvelope(postView),
  handler: posts.list,
});
```

The client's `useList` and `useInfiniteList` are typed against it.

### Controllers stay thin

Controller handlers resolve input, call a service method, and return the
result (ADR-0008). Business logic lives in `defineService`:

```ts
api.post("/posts", {
  input: createPostInput,
  output: postView,
  handler: (ctx) => PostsService.create(ctx.input.body),
});
```

This keeps routes declarative, services testable, and policy checks adjacent to
the compute that needs them.

### Writing an API

1. Model the data (`10-database.md#database-setup`).
2. Put compute in a service (`ADR-0008`).
3. Expose it with a contract-first route (`#routing`).
4. Protect it with middleware and policies (`#middleware-and-auth`).
5. Consume it from the client (`09-client.md#rpc-client`).

### Model CRUD auto-routes

Each `defineModel` automatically exposes 5 REST endpoints at
`/api/{pluralized-model-name}`, eliminating the need for manual CRUD
controllers:

| Method   | Path             | Operation | Description                    |
| -------- | ---------------- | --------- | ------------------------------ |
| `GET`    | `/api/posts`     | List      | Query with filters, pagination |
| `GET`    | `/api/posts/:id` | Get       | Fetch single resource          |
| `POST`   | `/api/posts`     | Create    | Create new resource            |
| `PATCH`  | `/api/posts/:id` | Update    | Partial update                 |
| `DELETE` | `/api/posts/:id` | Delete    | Remove resource                |

```ts
// Just this:
const Post = defineModel((f) => ({
  id: f.id(),
  title: f.string().unique(),
  body: f.text().optional(),
}));

// Automatically gives you:
// GET    /api/posts
// GET    /api/posts/:id
// POST   /api/posts
// PATCH  /api/posts/:id
// DELETE /api/posts/:id
```

These routes respect model-level `permission` settings and validation schemas.
Custom routes can extend or override the auto-generated ones via a controller.

## Error handling

### The taxonomy

| Code           | HTTP | Meaning                                         | Thrown by              |
| -------------- | ---- | ----------------------------------------------- | ---------------------- |
| `BAD_REQUEST`  | 400  | Malformed input that isn't schema-validatable   | framework              |
| `UNAUTHORIZED` | 401  | No session or invalid credentials               | auth, guards           |
| `FORBIDDEN`    | 403  | Policy denial                                   | policies, `permission` |
| `NOT_FOUND`    | 404  | Missing resource or route                       | `findOrFail`, router   |
| `CONFLICT`     | 409  | Uniqueness or optimistic-concurrency violations | model layer            |
| `VALIDATION`   | 422  | Schema failures                                 | validation stage       |
| `RATE_LIMITED` | 429  | Rate limit tripped                              | middleware             |
| `INTERNAL`     | 500  | Unhandled                                       | catch-all              |

### Authoring errors

```ts
import { error, NotFoundError, ForbiddenError } from "@kwivajs/http";

// Helper return (preferred in handlers)
return error("NOT_FOUND", { message: "no such post" });
return error("VALIDATION", {
  issues: [{ path: "title", message: "too long" }],
});

// Typed exceptions (preferred in services/models)
throw new NotFoundError("post", id);
throw new ForbiddenError("posts.publish");
```

Custom codes register in `src/config/errors.ts` with a status mapping. Extend
the taxonomy; never bypass it.

### Response shape

```jsonc
{
  "error": {
    "code": "NOT_FOUND",
    "message": "no such post",
    "requestId": "req_...",
  },
}
```

Validation errors include field-level messages:

```jsonc
{
  "error": {
    "code": "VALIDATION",
    "message": "Invalid input",
    "requestId": "req_...",
    "fields": {
      "title": ["required", "too long"],
      "body": ["optional"],
    },
  },
}
```

### Handling stages

1. Any throw or `error()` return in any lifecycle stage enters `onError`.
2. Mapping order: typed exception → registered custom → `INTERNAL`.
3. `onError` hooks (app/controller-scoped) can translate domain exceptions
   before mapping (e.g. `StripeError → 'PAYMENT'`).
4. After mapping: OTel span records the code; metrics count per code + route.

Production hides internals for `INTERNAL`; dev shows the full stack.

### Model-layer integration

- `findOrFail` → `NOT_FOUND`.
- Unique constraint violations → `CONFLICT` with the offending field.
- Soft-delete mismatch → `NOT_FOUND` (trashed rows are invisible by default).

### Client-side typing

```ts
const res = await client.PostsController.get(id);
if (res.error) {
  switch (res.error.code) {
    case "NOT_FOUND": // handle
    case "FORBIDDEN": // handle
  }
}
```

The discriminated union comes from the taxonomy; no string matching.

## Validation

### Schema-first validation

Every route declares its contract with Standard Schema (Valibot, Zod, or
equivalent). Validation runs in `onParse` before the handler:

```ts
import * as v from "valibot";

const createPostInput = v.object({
  body: v.object({
    title: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
    body: v.optional(v.string()),
  }),
  query: v.object({
    draft: v.optional(v.string()),
  }),
});

api.post("/posts", {
  input: createPostInput,
  handler: (ctx) => ctx.input.body.title, // typed as string
});
```

### What validates where

| Phase            | Validates                                                   | Short-circuits to       |
| ---------------- | ----------------------------------------------------------- | ----------------------- |
| `onParse`        | body, query, params, headers, cookies against route schemas | 422 `VALIDATION`        |
| `onBeforeHandle` | auth, policies, custom guards                               | 401/403                 |
| Handler          | business rules                                              | throws typed exceptions |

Validation errors return 422 with field-level messages, making form
integration straightforward.

### Headers and cookies

Headers and cookies can be schema-validated:

```ts
api.get("/data", {
  input: {
    headers: v.object({ "x-tenant-id": v.string() }),
    cookies: v.object({ session: v.string() }),
  },
  handler: (ctx) => ctx.input.headers["x-tenant-id"],
});
```

Multipart uploads validate with `file({ mime, maxBytes, extensions })`,
`files({ ... , min, max })` and the `formFile`/`formFiles` readers. `File`
schemas have no JSON Schema representation, so document multipart fields
manually as `{ type: "string", format: "binary" }` in OpenAPI.

## OpenAPI

### Spec rendering

The route manifest (IR) powers OpenAPI 3.1. The spec is served at boot
from the manifest, not by visiting routes at runtime:

- `/openapi.json` — the OpenAPI 3.1 spec
- `/docs` — Scalar API reference (customizable via `OpenAPIOptions.scalar`)

Rendering uses Elysia's OpenAPI plugin with Scalar as the provider. Routes
carry docs-only `detail` metadata (summary, description, tags, operation id)
— no runtime schemas, so the Kwiva pipeline stays the only validator. Route
contracts reach the spec through the plugin's `references` map, built from
each route's `input`/`output` Standard Schemas and converted by
`@valibot/to-json-schema`; model `components.schemas` derive from the model
IR. WebSocket routes are hidden from the spec and listed under
`x-kwiva-websockets`.

### Route metadata

Every route contributes to the manifest:

```ts
api.post("/posts", {
  input: createPostInput,
  output: postView,
  summary: "Create a new post",
  description: "Creates a post with the given title and body.",
  tags: ["posts"],
  deprecated: false,
  operationId: "createPost",
  openAPI: { security: [{ bearerAuth: [] }] }, // escape hatch
});
```

### Model schemas

Model schemas, enums, relations, pagination, and error responses all derive
from the model IR automatically. No manual OpenAPI annotation needed.

### Build output

`kwiva build --docs` emits the spec as a build artifact for external
consumers.

## Streaming and server-sent events

### SSE routes

For one-directional feeds where WebSocket is overkill:

```ts
api.get("/feed", {
  handler: ({ stream }) =>
    stream((controller) => {
      const unsub = posts.on("created", (post) => controller.enqueue(post));
      return () => unsub();
    }),
});
```

SSE routes use the same lifecycle as HTTP routes but stay open. The
`stream` helper manages heartbeats, event IDs, and reconnection; call
`controller.close()` to end a finite feed (the setup cleanup still runs).

### Async generators

Any handler that returns an `AsyncIterable` streams to the client:

```ts
api.get("/logs", {
  handler: async function* () {
    for await (const line of tailLog()) {
      yield line;
    }
  },
});
```

Async iterables stream as server-sent events by default (ADR-0011).

## Caching

### Route rules

Route-level response caching is configured in `src/config/routes.ts` — the
file name is the section key (ADR-0013):

```ts
export default defineConfig({
  "/products/**": { isr: 300, cache: { tags: ["catalog"] } },
  "/pricing/**": { static: true },
  "/news/**": { swr: 60 },
});
```

| Rule                   | Behavior                                                   |
| ---------------------- | ---------------------------------------------------------- |
| `cache: n`             | Serve cached response for n seconds                        |
| `swr: n`               | Stale-while-revalidate: serve stale, refresh in background |
| `isr: n`               | Regenerate static page on interval                         |
| `static` / `prerender` | Build-time only                                            |

Public pages only; never session-bearing responses.

### Backing store

Route rules and model invalidation share the `@kwivajs/core` cache facade
(`getCache()`), backed by sealed Keyv v6 (ADR-0019; memory by default,
sqlite/file, redis, or postgres adapters). The route-rule layer stores the
rendered response through that facade with the rule's tags; it does not run a
second cache. `src/config/cache.ts` selects the driver and default TTL, and
`invalidateTags([...])` deletes the tagged keys across both route-rule entries
and app entries written with `cache.set(..., { tags })`. Tenant scopes prefix
both keys and tag indexes; `Set-Cookie` responses are still refused.

### Per-route cache options

Routes can declare cache rules inline:

```ts
api.get("/products", {
  cache: { maxAge: 300, swr: true, tags: ["catalog"] },
  handler: () => products.list(),
});
```

### Conditional requests

The framework synthesizes `ETag` headers and handles `If-None-Match` for
`304` responses. Cache rules control `Vary`, `Cache-Control`, and `X-Cache`
headers.

### Invalidation

| Trigger                       | Effect                                                                  |
| ----------------------------- | ----------------------------------------------------------------------- |
| Model write (auto)            | Purge that model's cache keys                                           |
| `invalidateTags([...])`       | Purge tagged keys in the Keyv-backed store, including route-rule caches |
| `invalidate(Model)` on client | Refresh data-hook queries for the model                                 |

### Session and personalization

Session-dependent responses must stay dynamic. The framework refuses to
cache `Set-Cookie` responses. The pattern: cached public shell +
`useResource`-driven private fragments.

## Health checks

`defineHealthCheck` units in `src/app/health/` feed the liveness/readiness
routes the boot seam mounts when checks or a `health` config section exist:

- `GET /health` and `/health/live` — liveness; never touches dependencies.
- `GET /health/ready` — runs every check concurrently with a per-check
  timeout and returns `{ status, checks }` as 200 or 503.

```ts
// src/app/health/database-check.ts
import { databaseCheck, defineHealthCheck } from "@kwivajs/http";

export const DatabaseCheck = defineHealthCheck(databaseCheck());
```

`databaseCheck()` and `cacheCheck()` are built in; any function returning
`boolean` or `{ ok, detail? }` can be wrapped. A thrown error or timeout is a
failed check, never a rejected batch. Paths, timeout and error status come from
`src/config/health.ts` (`validateHealthConfig`); `createHealthController`
mounts the same routes manually.

## MCP

`@kwivajs/mcp` exposes opted-in models and controllers as agent tools over MCP
v2 (ADR-0021). The engine `@modelcontextprotocol/server` is sealed in
`src/mcp/mcp-adapter.ts`; no engine type reaches app code. Tools are an
additive read/write surface over the same routes, abilities, validators, and
tenant scope — not a second authorization path.

### Configuration

`src/config/mcp.ts` is a plain section (`McpConfig`):

```ts
export default defineConfig({
  enabled: true,
  route: "/mcp", // streamable HTTP mount inside the request pipeline
  transport: "streamable", // or "stdio"
  auth: "session", // session | bearer | none (none only for stdio)
  models: ["post", "invoice"],
  controllers: ["reports"],
  readOnly: false, // true → list/get tools only
  scopes: [],
});
```

`auth: "none"` with `transport: "streamable"` is rejected at validation time;
`kwiva mcp` (stdio) is the only unauthenticated mode. Disabling `mcp` removes
the mount entirely.

### Tools

Per opted-in model the package generates `{model}_list`, `{model}_get`,
`{model}_create`, `{model}_update`, and `{model}_delete` from the same REST
handlers (with `readOnly` keeping only `list`/`get`); controllers contribute
`{controller}_{action}`. Custom tools use `defineMcpTool` (const suffix
`Tool`) discovered from `src/app/mcp/tools/`:

```ts
import { defineMcpTool } from "@kwivajs/mcp";

const DraftInvoiceEmailTool = defineMcpTool({
  description: "Draft a collection email",
  input: v.object({ invoiceId: v.string() }),
  ability: "invoices.read",
  handler: async ({ input, session }) => draftEmail(input.invoiceId, session),
});
```

`registerMcpTool` binds the const name; `MCP_TOOL_SUFFIX` is `"Tool"`. Tool
input schemas derive from the model's Standard Schema (the same conversion
OpenAPI uses), so field descriptions flow into `inputSchema`. Server-side
helpers (`createMcpServerHandler`, `runStdio`, `executeToolCall`,
`toolError`) live under `@kwivajs/mcp/server`.

### Auth, errors, and audit

Every `tools/call` re-enters the ambient auth and tenant scope via ALS, checks
the `{resource}.{action}` ability, and applies the fixed-window rate limiter.
Failures never surface as HTTP 500s: policy denial, validation issues, and
exceptions return an MCP tool result with `isError: true` and textual
`content` (validation `fields` are stringified for agents). Cross-tenant
requests fail closed. Only tool metadata (name, principal, elapsed, outcome)
is logged through evlog as `mcp.tool`; payloads are never logged.

### CLI

- `kwiva mcp` — serve tools over stdio for Claude Desktop / dev tools.
- `kwiva mcp:print-config` — print an agent-side client JSON config.
- `kwiva doctor` — validate storage, search, and MCP config (tool discovery
  counts included).

`GET`/`HEAD` on the HTTP mount return a 405 tool-problem response. An
`auth: "none"` setting is refused there with a 401 and a `kwiva doctor` hint.
