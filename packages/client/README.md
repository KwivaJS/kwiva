# @kwivajs/client

The typed client for Kwiva: a single RPC singleton built from configuration,
plus data hooks, forms, SSR query hydration and WebSocket subscriptions.

Eden Treaty and TanStack Query are sealed inside this package. Application code
imports `@kwivajs/client` — never Eden or TanStack directly.

## Install

```bash
bun add @kwivajs/client
```

## What it owns

- The `client` singleton: a proxy over the app's route map, typed by generated
  route-tree contracts.
- `initClient` / `resetClient` / `getClientSnapshot` for the boot seam.
- Query infrastructure around TanStack Query: `createQueryClient`,
  `ClientProvider`, `prefetchRoute`, `dehydrateClient`, `flushQueryClient`.
- Read hooks: `useResource`, `useList`, plus infinite lists and optimistic
  mutations.
- Transport-level error normalization: `toClientError`, `ClientErrorShape`,
  `onError`.
- Form state via `useForm`, and WebSocket subscriptions with reconnect
  backoff (`connectRoute`, `resolveReconnect`, `reconnectDelayMs`).

## Usage

### Configure

The client is a plain section in `src/config/client.ts` — there is no
`defineClient` factory:

```ts
// src/config/client.ts
import { defineConfig } from "@kwivajs/core";

export default defineConfig({
  baseUrl: "http://localhost:3000",
  headers: { "X-Client-Version": "1.2.0" },
  credentials: "include",
});
```

### Call routes

```ts
import { client } from "@kwivajs/client";

const post = await client.PostsController.get({ params: { id } });
const created = await client.PostsController.create({
  body: { title: "Hello" },
});

await client.PostsController.update(
  { params: { id }, body: { title: "New" } },
  { headers: { Authorization: bearer } }
);
```

Method names are route ids (`Controller.action`); `params`, `query` and `body`
are present only when the route contract declares them. A contract change
becomes a compile error at the call site.

### Hooks

```tsx
import { useList, useResource } from "@kwivajs/client";

const { data: posts, isPending } = useList("PostsController.list", {
  query: { page: 1 },
});
const { data: post } = useResource("PostsController.get", {
  params: { id },
});
```

Wrap the app in `ClientProvider` to share the query client, and use
`prefetchRoute` plus `dehydrateClient` during SSR.

### Forms

```tsx
import { useForm } from "@kwivajs/client";

const form = useForm({ title: "" });

await form.post("PostsController.create");
// form.processing, form.errors, form.data.title
```

### WebSocket

```ts
import { connectRoute, getClientSnapshot } from "@kwivajs/client";

const sub = connectRoute(
  "ChatController.stream",
  { params: { roomId } },
  {
    baseUrl: getClientSnapshot().baseUrl,
    routes: getClientSnapshot().routes,
    handlers: { onMessage: (message) => append(message) },
  }
);
sub.close();
```

Reconnect uses exponential backoff with the exported `DEFAULT_RECONNECT`
policy, configurable per app through `WebSocketConfig`.

## Main exports

`client`, `callRoute`, `initClient`, `resetClient`, `getClientSnapshot`,
`substitutePath`, `toClientError`, `ClientProvider`, `createQueryClient`,
`getQueryClient`, `resetQueryClient`, `clearQueryCache`, `prefetchRoute`,
`dehydrateClient`, `flushQueryClient`, `useResource`, `useList`, `useForm`,
`connectRoute`, `onAggregateStatus`, `resolveReconnect`,
`reconnectDelayMs`, `DEFAULT_RECONNECT`, and their exported types.

## Documentation

- <https://kwiva.js.org>
- [Client, hooks and SSR](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/09-client.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivaclient--typed-client)
