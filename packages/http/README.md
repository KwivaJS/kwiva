# @kwivajs/http

HTTP for Kwiva: the Elysia-backed server, the route engine, the request
pipeline, WebSocket channels, and Scalar OpenAPI docs.

Elysia is sealed inside this package. Application code imports
`@kwivajs/http` (or only its own `@kwivajs/*` packages) and never touches Elysia
directly.

## Install

```bash
bun add @kwivajs/http
```

## What it owns

- The server and route engine (`defineController`, `defineRoute`,
  `defineContract`).
- The request pipeline: middleware, validation, error normalization and
  response shaping.
- Session transport and route ids used by the typed client.
- WebSocket channels, presence and broadcasting.
- OpenAPI manifest generation and the Scalar docs mount.
- Built-in middleware: `cors()`, `csrf()`, `rateLimit()`, `guard()`.

## Usage

### Controller

Controllers group routes under one prefix. **Const names end with
`Controller`:**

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

### Contract-bound routes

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

Contracts carry Standard Schema request/response sections and feed the typed
client and OpenAPI output.

### Middleware

```ts
import { defineMiddleware } from "@kwivajs/http";

export const RequestIdMiddleware = defineMiddleware(async (ctx, next) => {
  ctx.setHeader("x-request-id", crypto.randomUUID());
  return next();
});
```

Middleware receives the HTTP context and `next`; it can short-circuit, set
headers, redirect, or throw typed errors.

### WebSocket

```ts
import { channel, broadcast } from "@kwivajs/http";

const chat = channel("chat.room-1").policy("chat.join");
broadcast(chat, "message", { id: "m1" });
```

`channel`, `broadcast`, `presence`, `broadcastEvent` and `emitAndBroadcast`
cover pub/sub, presence rooms and the bridge from domain events to channels.

### OpenAPI

`bootApp` mounts Scalar docs when `src/config/openapi.ts` enables them;
`mountOpenAPI`, `manifestReferences` and `modelSchemas` are available for
custom wiring.

## Main exports

`defineController`, `defineMiddleware`, `defineRoute`, `defineContract`,
`createServer`, `bootApp`, `channel`, `broadcast`, `presence`,
`broadcastEvent`, `emitAndBroadcast`, `cors`, `csrf`, `guard`, `rateLimit`,
`redirect`, `back`, `away`, `mountOpenAPI`, `manifestReferences`,
`modelSchemas`, `resolveServerLimits`, `validateServerConfig`, and `v`
(Valibot builders re-exported so app code imports only `@kwivajs/*`).

Subpath export: `@kwivajs/http/shared`.

## Configuration

`src/config/server.ts` is validated by `validateServerConfig` and controls
host, port, body limits, timeouts, CORS/CSRF defaults and rate limits.

## Documentation

- <https://kwiva.js.org>
- [Server, routing and middleware](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/11-server.md)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivahttp--http-routing-pipeline-websocket)
