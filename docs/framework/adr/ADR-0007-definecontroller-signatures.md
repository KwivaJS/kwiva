---
title: ADR-0007 — defineController, a unified signature
status: Accepted
date: 2026-09-19
scope: @kwivajs/http
---

# ADR-0007 — defineController, a unified signature

## Context

Controllers range from a single health route to a twenty-route resource. Files
vary so much in size that the framework must read identically for a one-route
controller and a many-route controller, and stay teachable in one line. The
answer is one signature that scales by the _content_ of its options rather than
by its spelling.

## Decision

`defineController` has exactly **one signature**:

```ts
const PostsController = defineController(options);
```

- The `const` name **is** the controller identity — no string name argument.
  Const names must end with `Controller` suffix.
- `options` — `{ prefix?, middleware?, routes }`.
- `routes(api)` — the one way routes are declared. The builder exposes
  `.get`, `.post`, `.put`, `.patch`, `.delete`, and `.ws`; each takes a path and a
  route, where a route is either a handler or a route-options object
  `{ input?, output?, middleware?, handler }`.
- `prefix` — a path prefix for the whole controller (`/posts`).
- `middleware` — middleware applied before every route in the controller.

Compact controller:

```ts
const HealthController = defineController({
  routes: (api) => api.get("/", () => ({ status: "ok" })),
});
```

Granular controller with the same signature:

```ts
const PostsController = defineController({
  prefix: "/posts",
  middleware: [requireAuthMiddleware],
  routes: (api) => {
    api.get("/:id", getPost);
    api.post("/", {
      input: createPostInput,
      output: postView,
      middleware: [validateCsrfMiddleware],
      handler: createPost,
    });
  },
});
```

The API does not overload; the builder remains the single idiom for declaring
routes. One signature scales by content, not by spelling.

## Rationale

- One signature is teachable in one line and gives every file the same opening
  cadence (`const PostsController = defineController({ ... })`), with depth that
  scales by how much a controller needs.
- The const name stays out front, so route identity, client method naming
  (`client.PostsController.get`), and `route:list` output derive uniformly.
- A builder-only route surface keeps every route on one typed path (verb, path,
  schema, middleware), which middleware resolution, generators, and client
  generation depend on.

## Consequences

- One canonical shape for docs, generators, and examples; learning paths do not
  fork.
- `kwiva make:controller` emits this signature, with options filled according
  to what the controller needs.
- Route ids derive deterministically from controller const name plus verb and
  path, keeping typing and tooling predictable (ADR-0011, ADR-0006).
