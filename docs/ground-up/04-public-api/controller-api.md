# Controller API

> Controllers are thin HTTP adapters that compile into route handlers at boot.

## 1. Definition

```ts
export const PostController = defineController({
  prefix: "/posts",
  middleware: [authMiddleware],
  middlewareGroups: { web: [csrfMiddleware] },
  routes: (api) => {
    api.get("/", { name: "posts.index", output: PostList, handler: index });
    api.get("/:id", {
      name: "posts.show",
      input: { params: PostParams },
      output: PostResource,
      handler: show,
    });
    api.post("/", {
      name: "posts.store",
      input: { body: CreatePost },
      output: PostResource,
      permission: "posts.create",
      handler: store,
    });
  },
});
```

The exported const name is the controller identity; route ids are
`PostController.index` etc., and `name` is the public route name.

## 2. Handlers

A handler is a function `(ctx) => Response | unknown`:

```ts
const show: RouteHandler = async (ctx) => {
  const post = await loadService(PostService).findOrFail(ctx.params.id);
  return ctx.json(PostResource.make(post));
};
```

Dependency access is explicit: `loadService` from the booted app, or a provider
injected at compile time. There is no `ctx.services["anything"]`.

## 3. Contracts

A contract packages input, output, authorization and preparation:

```ts
export const StorePost = defineContract({
  request: {
    body: CreatePost,
    authorize: (ctx, user) => user.can("posts.create"),
    prepare: (raw) => ({ ...raw, body: normalize(raw.body) }),
  },
  response: {
    schema: PostResource,
    status: 201,
    transform: (post) => PostResource.make(post),
  },
});

api.post("/", { contract: StorePost, handler: store });
```

The contract is one object reusable across routes, and the handler's `ctx.input`
and return type follow from it.

## 4. Guards and groups

```ts
api.guard({ middleware: [auth], permission: "admin" }, (admin) => {
  admin.get("/users", listUsers);
});
```

Controller-level middleware seeds the outermost scope; guards merge inward.

## 5. What a controller must not do

- Business logic (delegate to services).
- Direct SQL (models/services own data access).
- Construct the response envelope by hand if a contract exists.
- Read `process.env` (config is injected).
- Import engines.

## 6. Compilation

At boot, each controller is:

1. bound to route ids,
2. middleware-resolved,
3. contract-split into section schemas,
4. compiled into one handler per route with its middleware chain.

No controller object is instantiated per request.

## 7. Testing

```ts
const res = await app.request("GET", "/posts/1");
expect(res.status).toBe(200);
```

Controllers are tested through the in-process server; services can be overridden
in the test app.

## 8. Evaluation

| Criterion     | Assessment                                |
| ------------- | ----------------------------------------- |
| Boilerplate   | few lines per route; contract optional    |
| Inference     | input/output/params from schemas          |
| Composition   | groups, guards, contract reuse            |
| Runtime       | compiled at boot                          |
| Debuggability | route ids and names are stable and listed |
