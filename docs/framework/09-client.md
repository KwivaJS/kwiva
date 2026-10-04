# Client

## RPC client

### The client

The typed client is a **singleton** built by the framework from the `client`
section of `src/config/` (ADR-0013) — there is no `defineClient` factory.
Configure once, import anywhere:

```ts
// src/config/client.ts
import { defineConfig } from '@kwiva/core'

export default defineConfig({
  baseUrl: 'http://localhost:3000',
  headers: { 'X-Client-Version': '1.2.0' },
  credentials: 'include',
})
```

```ts
import { client } from '@kwiva/client'

const post = await client.PostsController.get({ params: { id } })
const created = await client.PostsController.create({ body: { title: 'Hello' } })
```

`client` is a proxy over the app's routes: every method is named by
a route id (`PostsController.get`, `PostsController.create`) and typed by the route's `input`/
`output` schemas (ADR-0011). A route contract change surfaces as a compile
error here. One app has one client; alternate clients are not constructed
(per-call options and env-backed config cover the real cases).

### Configuration

| Option (`src/config/client.ts`) | Purpose |
| --- | --- |
| `headers` | Default headers attached to every call. |
| `credentials` | Cookie behavior for session-based auth. |
| `fetch` | Custom fetch adapter (tests, server rendering, edge). |
| `baseUrl` | The app origin the client talks to. |
| `onError` | Global error normalization hook (defaults to the error contract in `11-server.md#api-design`). |

Options can be overridden per call:

```ts
await client.Posts.get({ params: { id } }, { headers: { Authorization: bearer } })
```

### Params, query, body

Route schemas decide what a call accepts — `params`, `query`, and `body` each
optional and present only when the route declares them:

```ts
// GET /posts?page=1
await client.PostsController.list({ query: { page: 1 } })

// PATCH /posts/:id with a body
await client.PostsController.update({ params: { id }, body: { title: 'New' } })
```

### Errors

Calls throw on non-success responses with the framework error shape
(`11-server.md#api-design`):

```ts
try {
  await client.PostsController.create({ body })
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
const { session } = useSession()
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
  baseUrl: 'http://localhost:3000',
  websocket: {
    url: 'ws://localhost:3000',
    reconnect: { enabled: true },
    headers: () => ({ Authorization: `Bearer ${token}` }),
  },
})
```

RPC calls over WS use the same typed interface as HTTP calls:

```ts
const result = await client.ChatController.send({ body: { text: 'hello' } })
```

### Reconnection

The WebSocket link has built-in reconnection. Configure delay and max attempts
in the same section:

```ts
// src/config/client.ts
export default defineConfig({
  baseUrl: 'http://localhost:3000',
  websocket: {
    url: 'ws://localhost:3000',
    reconnect: {
      enabled: true,
      delay: (info) => info.attempt === 1 ? 0 : 2000,
      maxAttempt: 10,
    },
  },
})
```

When the connection drops, the link tears down in-flight calls and
reconnects automatically. Subscription hooks re-subscribe on reconnect.

### useWsSubscription

Subscribe to a server-pushed stream (async generator route). The hook takes no
client argument — `rpc` is the singleton (ADR-0013):

```tsx
import { useWsSubscription, useConnectionState } from '@kwiva/client'

function ChatFeed({ roomId }: { roomId: string }) {
  const { status } = useConnectionState()
  const { data: event, error } = useWsSubscription(
    (rpc, signal) => rpc.ChatController.feed({ params: { roomId } }, { signal }),
  )

  if (status !== 'connected') return <p>Connecting...</p>
  if (error) return <p>Error: {error.message}</p>

  return (
    <div>
      {event?.type === 'message' && <p>{event.user}: {event.text}</p>}
      {event?.type === 'joined' && <p>{event.user} joined</p>}
    </div>
  )
}
```

The hook handles:

- **Connected-gating**: subscribes only when the WS is connected.
- **Re-subscribe on reconnect**: tears down and re-opens the subscription
  automatically.
- **Abort teardown**: cancels the in-flight stream when the component unmounts
  or the connection drops.
- **Error surfacing**: non-abort errors appear in `error`; abort-shaped
  rejections from connection drops are suppressed.

Returns `{ data, error, status }` where:

- `data` is the latest event (persists across reconnects).
- `error` is the last non-abort error.
- `status` is `'idle'` (disconnected), `'active'`, `'error'`, or `'completed'`
  (stream finished).

### useConnectionState

Track the WebSocket connection state:

```tsx
import { useConnectionState } from '@kwiva/client'

function ConnectionBadge() {
  const { status } = useConnectionState()
  return <span>{status === 'connected' ? 'Online' : 'Offline'}</span>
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

All five hooks are direct exports of `@kwiva/client`, bound to the singleton:

```ts
import { useList, useResource, useMutation, useInfiniteList,
         invalidate } from '@kwiva/client'
```

| Hook | Use for | Maps to |
| --- | --- | --- |
| `useResource` | one entity by id | a `get`-style route |
| `useList` | a page of entities | a `list`-style route |
| `useInfiniteList` | paged scrolling | a `list`-style route with `page` |
| `useMutation` | create/update/remove | mutation routes |
| `invalidate` | clear cached path(s) | anywhere |

### useList

```tsx
function PostList() {
  const posts = useList('PostsController.list', { query: { page: 1, perPage: 20 } })
  // posts.data.???, posts.isLoading, posts.refetch, posts.error
}
```

The hook keys the request by its route id and arguments, so identical calls
share one cache entry.

### useResource

```tsx
const post = useResource('PostsController.get', { params: { id } })
```

Refetches when `id` changes; participates in the same cache.

### useMutation

```tsx
const createPost = useMutation('PostsController.create')
await createPost.mutate({ body })   // returns the created entity
```

Mutations invalidate dependent paths, by default the shared route family
(`Posts.*`), and accept an explicit key list for fine control:

```ts
await createPost.mutate({ body }, { invalidate: ['PostsController.get', 'PostsController.list'] })
```

### useInfiniteList

```tsx
const feed = useInfiniteList('PostsController.list', { query: { perPage: 10 } })
// feed.loadNext, feed.hasNext, feed.items
```

Appends pages into one items array; `invalidate` resets it.

### Refetch and staleness

The hooks are an optimistic, stale-while-revalidate cache:

- Reads re-render from cache on navigation and refetch in the background.
- `refetch()` forces a fresh read.
- `invalidate('PostsController.list')` marks a path stale and triggers the next render to
  refetch.
- Mutations write-through on success reflection (the create result appears
  immediately in read views).

### Server rendering

Hooks hydrate correctly under pages (`12-ui.md#pages-and-server-rendering`): the
server prefetch binds each hook's initial data to the rendered page, and the
client resumes from it without a repeat fetch.

### Type guarantees

Hook arguments and results are derived from the route's `input` and `output`
schemas. A route change that breaks a UI call fails to compile in the component
that renders it.
