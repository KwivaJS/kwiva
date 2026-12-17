# Client

## RPC client

### The client

The typed client is a **singleton** built by the framework from the `client`
section of `src/config/` (ADR-0013) — there is no `defineClient` factory.
Configure once, import anywhere:

```ts
// src/config/client.ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig({
  baseUrl: "http://localhost:3000",
  headers: { "X-Client-Version": "1.2.0" },
  credentials: "include",
});
```

```ts
import { client } from "@kwivajs/client";

const post = await client.PostsController.get({ params: { id } });
const created = await client.PostsController.create({
  body: { title: "Hello" },
});
```

`client` is a proxy over the app's routes: every method is named by
a route id (`PostsController.get`, `PostsController.create`) and typed by the route's `input`/
`output` schemas (ADR-0011) — types arrive via the generated route tree
(`ClientRegister` augmentation from `route-tree.gen.ts`). A route contract change surfaces as a compile
error here. One app has one client; alternate clients are not constructed
(per-call options and env-backed config cover the real cases).

Transport is Eden Treaty at runtime, sealed inside `@kwivajs/client`
(ADR-0012, ADR-0016): the proxy walks treaty paths from generated route
templates, so app code never touches Eden. Eden's static types target
Elysia 1.x — Kwiva supplies its own route-tree types over the untyped
runtime proxy. Boot wires the singleton once via `initClient` (config
section + generated route map; throws when unconfigured).

### Configuration

| Option (`src/config/client.ts`) | Purpose                                                                                        |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| `headers`                       | Default headers attached to every call.                                                        |
| `credentials`                   | Cookie behavior for session-based auth.                                                        |
| `fetch`                         | Custom fetch adapter (tests, server rendering, edge).                                          |
| `baseUrl`                       | The app origin the client talks to.                                                            |
| `onError`                       | Global error normalization hook (defaults to the error contract in `11-server.md#api-design`). |

`initClient` also accepts an `instance` (`ServerHandle`) option: an
in-process server whose `handle(request)` the client calls instead of the
network. `@kwivajs/testing`'s `createTestClient` uses it to configure the one
client singleton to talk to a booted app in tests (ADR-0024). App code does
not construct alternate clients.

Options can be overridden per call:

```ts
await client.Posts.get(
  { params: { id } },
  { headers: { Authorization: bearer } }
);
```

### Params, query, body

Route schemas decide what a call accepts — `params`, `query`, and `body` each
optional and present only when the route declares them:

```ts
// GET /posts?page=1
await client.PostsController.list({ query: { page: 1 } });

// PATCH /posts/:id with a body
await client.PostsController.update({ params: { id }, body: { title: "New" } });
```

### Errors

Calls throw on non-success responses with the framework error shape
(`11-server.md#api-design`):

```ts
try {
  await client.PostsController.create({ body });
} catch (err) {
  // err.code, err.message, err.requestId, err.fields
}
```

`onError` in the client config centralizes handling (logging, toasts) without
scattering try/catch.

### Auth on the client

With cookie sessions enabled (`src/config/auth.ts`), calls carry credentials
via `credentials: 'include'`. The session hook reads the same identity the
server sees (`11-server.md#middleware-and-auth`):

```ts
const { session } = useSession();
// session.user, or null before login
```

### Over the wire

Transport is JSON over HTTP. The pipe stays symmetric: what a route's `output`
serializes is what the client decodes, so client and server agree on wire
format by construction.

## WebSocket

### Connecting over WebSocket

The `client` config section accepts WebSocket options for routes declared with
`api.ws()` (`11-server.md#websocket-routes`). The singleton connects over WS
through Eden's WebSocket link (ADR-0012), speaking to Elysia's `.ws()` routes
(ADR-0011):

```ts
// src/config/client.ts
export default defineConfig({
  baseUrl: "http://localhost:3000",
  websocket: {
    url: "ws://localhost:3000",
    reconnect: { enabled: true },
    headers: () => ({ Authorization: `Bearer ${token}` }),
  },
});
```

RPC calls over WS use the same typed interface as HTTP calls:

```ts
const result = await client.ChatController.send({ body: { text: "hello" } });
```

### Reconnection

The WebSocket link has built-in reconnection. Configure delay and max attempts
in the same section:

```ts
// src/config/client.ts
export default defineConfig({
  baseUrl: "http://localhost:3000",
  websocket: {
    url: "ws://localhost:3000",
    reconnect: {
      enabled: true,
      delay: (info) => (info.attempt === 1 ? 0 : 2000),
      maxAttempt: 10,
    },
  },
});
```

When the connection drops, the link tears down in-flight calls and
reconnects automatically. Subscription hooks re-subscribe on reconnect.

### useWsSubscription

Subscribe to a server-pushed stream (async generator route):

```tsx
import { useWsSubscription, useConnectionState } from "@kwivajs/client";

function ChatFeed({ roomId }: { roomId: string }) {
  const { status } = useConnectionState();
  const {
    data: event,
    error,
    send,
  } = useWsSubscription("ChatController.wsFeed", { params: { roomId } });

  if (status !== "connected") return <p>Connecting...</p>;
  if (error) return <p>Error: {error.message}</p>;

  return (
    <div>
      {event?.type === "message" && (
        <p>
          {event.user}: {event.text}
        </p>
      )}
      {event?.type === "joined" && <p>{event.user} joined</p>}
    </div>
  );
}
```

Sockets are native WebSocket with reconnect/backoff owned by the connection
manager (attempts, delay fn, maxAttempts from config; cookie sessions ride
the upgrade). The hook handles:

- **Connected-gating**: subscribes only when the WS is connected.
- **Re-subscribe on reconnect**: tears down and re-opens the subscription
  automatically.
- **Abort teardown**: cancels the in-flight stream when the component unmounts
  or the connection drops.
- **Error surfacing**: non-abort errors appear in `error`; abort-shaped
  rejections from connection drops are suppressed.

Returns `{ data, error, status, send }` where:

- `data` is the latest event (persists across reconnects).
- `error` is the last non-abort error.
- `status` is `'idle'` (connecting/waiting), `'active'`, `'error'`, or
  `'completed'` (the server closed cleanly).
- `send` pushes client→server messages (the generator's iterator side).

Protocol note: WS routes are lockstep — each server yield awaits one client
message, and the server closes when the generator returns (that close is
what `completed` observes). Pure server-push streams ack each event.

### useConnectionState

Track the WebSocket connection state:

```tsx
import { useConnectionState } from "@kwivajs/client";

function ConnectionBadge() {
  const { status } = useConnectionState();
  return <span>{status === "connected" ? "Online" : "Offline"}</span>;
}
```

Status values: `'connecting'`, `'connected'`, `'disconnected'`.

### Server rendering

WebSocket subscriptions are client-only. The server prefetch phase
(`12-ui.md#pages-and-server-rendering`) does not open a WS connection; the
hook starts subscribing after hydration.

## Data hooks

The client (ADR-0013) surfaces the app's routes as React hooks bound to the
same contracts as direct calls, so reads and mutations stay typed and in step
with the API. Underneath, the hooks are TanStack Query queries (ADR-0012):
each hook's fetch is the Eden-backed route call, keys derive from route id +
arguments, and invalidation targets route families — none of which app code
sees.

### The hook set

All hooks are direct exports of `@kwivajs/client`, bound to the singleton:

```ts
import {
  useList,
  useResource,
  useMutation,
  useInfiniteList,
  invalidate,
  useForm,
} from "@kwivajs/client";
```

| Hook              | Use for              | Maps to                          |
| ----------------- | -------------------- | -------------------------------- |
| `useResource`     | one entity by id     | a `get`-style route              |
| `useList`         | a page of entities   | a `list`-style route             |
| `useInfiniteList` | paged scrolling      | a `list`-style route with `page` |
| `useMutation`     | create/update/remove | mutation routes                  |
| `useForm`         | Inertia-style forms  | mutation routes + field errors   |
| `invalidate`      | clear cached path(s) | anywhere                         |

### useList

```tsx
function PostList() {
  const posts = useList("PostsController.list", {
    query: { page: 1, perPage: 20 },
  });
  // posts.data.???, posts.isLoading, posts.refetch, posts.error
}
```

The hook keys the request by its route id and arguments, so identical calls
share one cache entry.

### useResource

```tsx
const post = useResource("PostsController.get", { params: { id } });
```

Refetches when `id` changes; participates in the same cache.

### useMutation

```tsx
const createPost = useMutation("PostsController.create");
await createPost.mutate({ body }); // returns the created entity
```

Mutations invalidate dependent paths, by default the shared route family
(`Posts.*`), and accept an explicit key list for fine control:

```ts
await createPost.mutate(
  { body },
  { invalidate: ["PostsController.get", "PostsController.list"] }
);
```

### useInfiniteList

```tsx
const feed = useInfiniteList("PostsController.list", {
  query: { perPage: 10 },
});
// feed.loadNext, feed.hasNext, feed.items
```

Appends pages into one items array; `invalidate` resets it.

### useForm

Inertia-style form state bound to a mutation route — `data`, per-field
`errors` (mapped from the framework `fields` shape), `processing`,
`submit` (+ `post`/`patch`/`put`/`delete` aliases — the route's method
wins), `transform`, `reset`, `clearErrors`, `setError`, `setData`:

```tsx
const form = useForm({ title: "" });
await form.post("PostsController.create"); // 422 → form.errors, no throw
```

Validation-shaped failures (422 or a `fields` body) populate `errors` and
resolve `undefined`; anything else throws. `progress` stays `null` — fetch
has no upload progress (XHR uploads are future work).

### Optimistic mutations and uploads

`useMutation(routeId, { optimistic })` snapshots the target cache entry,
cancels in-flight reads, applies `update(current, variables)`, and restores
the snapshot on error before invalidating on success. `useUpload(routeId)`
wraps `useMutation` and maps `{ file, files, field, fields }` onto
`FormData`.

### Prefetch, polling, and persistence

`prefetchRoute(routeId, args?)` warms the shared cache (pair it with
`setLinkPrefetcher` from `@kwivajs/ui`). Polling uses the query option
passthrough (`refetchInterval`). `enableCachePersistence({ storage })`
hydrates the cache once and writes throttled snapshots (default 24h
`maxAge`); the returned disposer stops writes, `clearPersistedCache()`
removes the entry. `createTokenRefreshFetch({ refresh })` retries a 401 once
with the refreshed bearer token, sharing one in-flight refresh.

### Refetch and staleness

The hooks are an optimistic, stale-while-revalidate cache:

- Reads re-render from cache on navigation and refetch in the background.
- `refetch()` forces a fresh read.
- `invalidate('PostsController.list')` marks a path stale and triggers the next render to
  refetch.
- Mutations write-through on success reflection (the create result appears
  immediately in read views).

### Server rendering

Hooks hydrate under pages (`12-ui.md#pages-and-server-rendering`)
automatically: each buffered document render gets one isolated server query
client (never shared across requests), the renderer discovers the
`useResource` / `useList` / `useInfiniteList` calls the page and its layouts
render, waits for their in-flight fetches, and dehydrates the cache into the
hydration seed (`window.__KWIVA__.query`). The client restores that seed
through `ClientProvider` on the first render, so the first browser paint
reuses the server data instead of fetching it again.

- `ClientProvider` binds the query client (browser singleton; per-render
  server clients) plus the hydration boundary. `kwiva new` generates
  `src/ui/layouts/root.tsx` with the provider; the renderer injects
  `queryClient` / `queryState` layout props so the initial seed is forwarded.
- Server query calls reuse the incoming request's headers (cookies,
  authorization, tenant, locale) through that per-render client, so page
  queries see the same identity as `load` without global mutable auth state.
- Query keys segment controller/method
  (`["kwiva", controller, method, args]`) so family invalidation
  prefix-matches every method — TanStack matches per segment.
- Discovery runs bounded render passes: a query rendered only after another
  query resolves may need an explicit `prefetchRoute`.
- Restored data still follows `staleTime`/`refetchOnMount`: with the shipped
  `staleTime: 0`, the browser may refetch after painting the cached data.
- Streaming SSR and JSON envelopes skip discovery: the early seed cannot
  carry a cache snapshot that has not settled.

### Query cache lifecycle

Beyond the hooks, `@kwivajs/client` exposes the cache lifecycle for SSR and
identity switches:

- `flushQueryClient(client)` awaits in-flight queries without rejecting on
  individual failures.
- `clearQueryCache(client?)` empties the in-memory cache (logout, tenant
  switch); pair it with `clearPersistedCache()` when persistence is enabled.
- `createQueryRendering()` returns the opaque adapter `@kwivajs/ui` consumes
  (`createClient` / `flush` / `dehydrate`) so the query engine stays sealed
  here.
- `createQueryClient` / `getQueryClient` / `dehydrateClient` /
  `resetQueryClient` remain the manual primitives behind the automatic path.

### Type guarantees

Hook arguments and results are derived from the route's `input` and `output`
schemas. A route change that breaks a UI call fails to compile in the component
that renders it.

### Refinement notes (R2)

The client is organized as three explicit layers: transport (`client` singleton
and generated route map), cache/query (TanStack Query plus the official
persister), and realtime (a finite-state connection manager). Consequences for
callers:

- Failed calls throw real `Error` instances (`KwivaError`-based) carrying the
  documented `code/message/requestId/fields/status`; `onError` observes but
  cannot replace them.
- Query args are canonicalized (deep-sorted, undefined dropped) before keying,
  so argument object order no longer creates duplicate cache entries.
- Per-call mutation invalidation rides TanStack `meta`; concurrent
  `mutate()`/`mutateAsync()` calls keep their own targets. A family target
  (`"PostsController"`) now patches the family key for optimistic updates.
- `invalidate(targets, { client })` accepts an explicit query client for
  server-side use; without one on the server it is a no-op.
- Cache snapshots carry a `buster` version; stale or foreign snapshots are
  discarded. The `now` clock seam and throttle behavior are unchanged.
- Token refresh coalesces concurrent 401s, preserves the abort signal, and
  never retries more than once per request.
- WebSocket subscriptions key their effects on `query`, `reconnect`,
  `protocols` and the socket implementation. Sockets that exhaust their retry
  budget leave the aggregate registry, so `useConnectionState()` reports
  `"disconnected"` rather than staying `"connecting"` forever.
- `useUpload` uses distinct `field` (single) and `filesField` (multiple) names.
