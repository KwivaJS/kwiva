# @kwivajs/http

HTTP for Kwiva: the server, the route engine, the request pipeline, WebSocket
channels and OpenAPI docs.

The HTTP engine is sealed inside this package. Application code imports
`@kwivajs/http` (or only its own `@kwivajs/*` packages) and never touches the
engine directly.

## Install

```bash
bun add @kwivajs/http
```

## Quick start

Controllers group routes under one prefix. Const names end with `Controller`:

```ts
import { requireAuth } from "@kwivajs/auth";
import { defineController } from "@kwivajs/http";

export const PostsController = defineController({
  prefix: "/posts",
  routes: (api) => {
    api.get("/:id", getPost);
    api.post("/:id/comments", {
      input: createCommentInput,
      output: commentView,
      middleware: [requireAuth()],
      handler: createComment,
    });
  },
});
```

Routes are declared with `api.get`, `api.post`, `api.put`, `api.patch`,
`api.delete` and `api.ws`. A route is either a handler or an options object
with `input`, `output`, `middleware` and `handler`.

## What you get

- **The server and route engine** behind `defineController`, `defineRoute` and
  `defineContract`.
- **A request pipeline** with middleware, validation, error normalization and
  response shaping.
- **Contracts** that bind request/response schemas and feed both the typed
  client and OpenAPI output.
- **Session transport** and route ids used by `@kwivajs/client`.
- **WebSocket support**: typed routes, channels, presence and broadcasting.
- **OpenAPI manifests** and a docs mount.
- **Built-in middleware**: `cors()`, `csrf()`, `rateLimit()`, `guard()`, plus
  request-safety helpers (signed URLs, idempotency, webhooks, maintenance mode,
  API versioning, HTTP caching).
- **Model REST endpoints** with per-model query allowlists from `@kwivajs/data`.

## Contract-bound routes

```ts
import { defineContract, defineRoute, v } from "@kwivajs/http";

const createPostContract = defineContract({
  request: { body: v.object({ title: v.string() }) },
  response: { schema: v.object({ id: v.string() }), status: 201 },
});

export const createPost = defineRoute(createPostContract, async (ctx) => ({
  id: "1",
}));
```

Contracts carry Standard Schema request/response sections. `v` re-exports the
schema builders so app code imports only `@kwivajs/*`.

## Middleware

```ts
import { defineMiddleware } from "@kwivajs/http";

export const RequestIdMiddleware = defineMiddleware(async (ctx, next) => {
  ctx.setHeader("x-request-id", crypto.randomUUID());
  return next();
});
```

Middleware receives the HTTP context and `next`; it can short-circuit, set
headers, redirect, or throw typed errors.

## WebSocket

```ts
import { channel, broadcast } from "@kwivajs/http";

const chat = channel("chat.room-1").policy("chat.join");
broadcast(chat, "message", { id: "m1" });
```

`channel`, `broadcast`, `presence`, `broadcastEvent` and `emitAndBroadcast`
cover pub/sub, presence rooms and the bridge from domain events to channels.

## Configuration

`src/config/server.ts` is validated at boot and controls host, port, body
limits, timeouts, CORS/CSRF defaults and rate limits. OpenAPI docs mount when
`src/config/openapi.ts` enables them.

## How it fits

`@kwivajs/http` depends on `@kwivajs/core`, `@kwivajs/data` and
`@kwivajs/events`. `@kwivajs/auth`
adds auth middleware to its pipeline, `@kwivajs/ui` serves pages through it,
`@kwivajs/events` broadcasts over its channels, and `@kwivajs/client` consumes
the route contracts it declares.

Subpath export: `@kwivajs/http/shared`.

## Maturity

Stable framework package (`1.0.0`), part of the `1.0.0` release train.

## Documentation

- <https://kwiva.js.org>
- [Server, routing and middleware](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/11-server.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivahttp--http-routing-pipeline-websocket)
