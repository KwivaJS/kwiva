# @kwivajs/client

The typed client for Kwiva: a single RPC singleton built from configuration,
plus data hooks, forms, SSR query hydration and WebSocket subscriptions.

The RPC transport and query layer are sealed inside this package. Application
code imports `@kwivajs/client`, never the underlying libraries.

## Install

```bash
bun add @kwivajs/client
```

## Quick start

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

Then call routes by their ids:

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

## Hooks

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

## Forms

```tsx
import { useForm } from "@kwivajs/client";

const form = useForm({ title: "" });

await form.post("PostsController.create");
// form.processing, form.errors, form.data.title
```

## WebSocket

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

## What you get

- The `client` singleton: a typed proxy over the app's route map.
- Boot-seam functions: `initClient`, `resetClient`, `getClientSnapshot`.
- Query infrastructure: `createQueryClient`, `ClientProvider`,
  `prefetchRoute`, `dehydrateClient`, `flushQueryClient`.
- Read hooks (`useResource`, `useList`), infinite lists and optimistic
  mutations.
- Transport-level error normalization: `toClientError`, `ClientErrorShape`,
  `onError`.
- Form state via `useForm`, and WebSocket subscriptions with reconnect
  backoff.

## How it fits

`@kwivajs/client` depends on `@kwivajs/core` and is fed route types by
`@kwivajs/http`. `@kwivajs/ui` hydrates it during SSR, `@kwivajs/auth` extends it
with session hooks, and `@kwivajs/testing` points it at an in-process server.

## Maturity

Stable framework package (`1.0.0`), part of the `1.0.0` release train.

## Documentation

- <https://kwiva.js.org>
- [Client, hooks and SSR](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/09-client.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivaclient--typed-client)
