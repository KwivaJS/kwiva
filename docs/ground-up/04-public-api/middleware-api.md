# Middleware API

> The pre-pass contract, extension typing, and built-in middleware.

## 1. Definition

```ts
export const authMiddleware = defineMiddleware(async (ctx, next) => {
  const session = await resolveSession(ctx.request);
  if (!session) return ctx.json({ error: "Unauthorized" }, { status: 401 });
  ctx.session = session; // typed extension
  ctx.user = session.user;
  await next();
});
```

Contract:

- `ctx` is the request context.
- `next(extension?)` continues; the extension is merged into the context.
- Returning a `Response` short-circuits.
- Returning nothing without calling `next()` is an error naming the middleware.
- Post-`next()` logic is not supported; use `afterHandle`.

## 2. Typing

Extensions are declared on the middleware:

```ts
const auth = defineMiddleware<{ session: Session; user: User }>(async (ctx, next) => { ... });
```

A route that lists `auth` in `middleware` sees `ctx.session` in its handler.
Because middleware arrays are statically typed, the extension composes through
tuples. Global/dynamic middleware cannot narrow handler types; it writes to the
typed `store` instead.

## 3. Registration scopes

```ts
api.get("/me", { middleware: [auth], handler: meHandler });

api.group("/admin", { middleware: [auth, admin] }, (admin) => { ... });

// Named group, resolved at boot
defineController({
  middlewareGroups: { web: [session, csrf] },
  routes: (api) => api.get("/", { middleware: ["web"], handler }),
});
```

Order: server middleware → controller/group middleware (outermost first) →
route middleware → macro-expanded middleware.

## 4. Built-ins

| Middleware                     | Purpose             | Notes                               |
| ------------------------------ | ------------------- | ----------------------------------- |
| `corsMiddleware(options)`      | CORS + preflight    | preflight route synthesized at boot |
| `csrfMiddleware(options)`      | double-submit token | cookie/header names configurable    |
| `rateLimitMiddleware(options)` | fixed-window limit  | shared-store backend when available |
| `requestIdMiddleware`          | id propagation      | no random UUID if header present    |
| `securityHeadersMiddleware`    | defaults            | HSTS, nosniff, frame options        |

Auth middleware lives in `@kwivajs/auth` (`requireAuth`, `guestOnly`).

## 5. Error middleware

A separate phase: `defineErrorHandler` hooks run in reverse registration order
and may return a replacement `Response`. They cannot swallow silently: an
unhandled error still reaches the contract.

```ts
registerErrorHandler((error, ctx) => {
  if (error instanceof PaymentDeclinedError) return ctx.json({...}, { status: 402 });
});
```

## 6. Testing

```ts
await app.request("/admin", { headers: { cookie: sessionCookie } });
```

Middleware can be tested through the app without a socket. A middleware unit can
also be invoked directly with a fake context.

## 7. Evaluation

| Criterion     | Assessment                                      |
| ------------- | ----------------------------------------------- |
| Boilerplate   | one wrapper per middleware                      |
| Naming        | const ends with `Middleware`                    |
| Composition   | arrays, groups, named groups                    |
| Inference     | extension types flow into handlers              |
| Runtime       | one `next` per request in the greenfield runner |
| Debuggability | `route:list --middleware`, errors name the step |
