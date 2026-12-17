# Routing API

> How a developer declares routes.

## 1. The route builder

```ts
api.get("/posts/:id", {
  name: "posts.show",
  input: { params: PostParams },
  output: PostResource,
  middleware: [authMiddleware],
  handler: (ctx) => ctx.json(loadService(PostService).show(ctx.params.id)),
});
```

Verbs: `get`, `post`, `put`, `patch`, `delete`, `head`, `options`, `ws`.
Every verb takes `(path, options)` or `(path, handler)`.

```ts
interface RouteOptions<P extends string, In, Out> {
  name?: string;
  input?: In;
  output?: Out;
  middleware?: Middleware[];
  beforeHandle?: BeforeHook[];
  afterHandle?: AfterHook[];
  bind?: Record<string, ModelFinder>;
  permission?: string;
  contract?: Contract;
  handler: RouteHandler<P, In, Out>;
}
```

## 2. Path types

The path string is a type: `"/posts/:id/comments/:comment"` yields
`{ id: string; comment: string }`. Wildcards (`/*`) yield `{ "*": string }`.
Optional segments are deferred (open question Q-R1).

```ts
api.get("/users/:id", (ctx) => {
  ctx.params.id; // string
});
```

## 3. Groups and prefixes

```ts
api.group(
  "/admin",
  { middleware: [authMiddleware, adminMiddleware] },
  (admin) => {
    admin.get("/users", { name: "admin.users", handler: listUsers });
  }
);

api.prefix("/api/v1", (v1) => {
  v1.get("/health", healthHandler);
});
```

Groups are registration-time sugar: prefixes join, middleware concatenates
outermost-first. No runtime nesting.

## 4. Reusable routes

```ts
const showPost = defineRoute({
  name: "posts.show",
  input: { params: PostParams },
  handler: (ctx) => ctx.json(...),
});

api.get("/posts/:id", showPost);
api.get("/admin/posts/:id", showPost);
```

## 5. Named routes and URL generation

```ts
routeUrl("posts.show", { id: 1 }); // "/posts/1"
```

Names are unique per app; duplicates are a boot error. URLs are generated from
the compiled manifest, not by string concatenation.

## 6. WebSocket routes

```ts
api.ws("/ws/chat/:room", {
  name: "chat.room",
  input: { params: RoomParams },
  handler: async function* (ctx) {
    for await (const message of ctx.messages) yield { echo: message };
  },
});
```

The handshake runs the same validation/auth phases as HTTP; messages are validated
against a declared message schema.

## 7. Metadata and docs

```ts
api.post("/posts", {
  name: "posts.create",
  summary: "Create a post",
  tags: ["posts"],
  permission: "posts.create",
  handler: createPost,
});
```

Metadata becomes `route:list` output and OpenAPI entries; it is never evaluated
per request.

## 8. Auto-REST

Model CRUD routes are opt-in:

```ts
api.resource(Post, { except: ["destroy"], permission: "posts" });
```

Auto-REST compiles to ordinary routes; it is not a separate dispatch path.

## 9. Evaluation

| Criterion     | Assessment                                             |
| ------------- | ------------------------------------------------------ |
| Boilerplate   | one call per route; path is the only required argument |
| Inference     | params from the path, input/output from schemas        |
| Composition   | groups, prefixes, reusable routes                      |
| Runtime       | all metadata compiled at boot                          |
| Debuggability | `route:list`, unique names, manifest                   |
