# Service API

> Services are the application's business-logic units. Providers are the
> dependency graph. They are different things and should not share a factory.

## 1. Two concepts

| Concept      | Purpose                                                                        | Lifetime                        | Example                          |
| ------------ | ------------------------------------------------------------------------------ | ------------------------------- | -------------------------------- |
| **Provider** | A dependency: infrastructure client, repository, config value, stateful helper | singleton / request / transient | `Database`, `Mailer`, `Clock`    |
| **Service**  | A business-logic unit used by controllers, jobs, commands                      | singleton (default)             | `PostService`, `CheckoutService` |

## 2. Providers

```ts
export const Database = defineProvider({
  lifetime: "singleton",
  use: () => createDatabase(config().database),
  dispose: (db) => db.close(),
});

export const Mailer = defineProvider({
  lifetime: "singleton",
  inject: { config: ConfigToken },
  use: ({ config }) => createMailer(config.mail),
});

export const RequestClock = defineProvider({
  lifetime: "request",
  use: () => new Clock(Date.now()),
});
```

- Tokens are the definitions themselves (class or branded value).
- `inject` is an object of dependencies; resolution is at boot.
- No decorators, no reflection, no string tokens.

## 3. Services

```ts
export const PostService = defineService({
  inject: { db: Database, mailer: Mailer },
  use: ({ db, mailer }) => ({
    async publish(id: string) {
      const post = await Post.findOrFail(id);
      await post.update({ publishedAt: new Date() });
      await mailer.send(PublishedMail, post);
      return post;
    },
  }),
});
```

Consumption:

```ts
const posts = loadService(PostService); // from the booted app
```

`loadService` resolves from the current scope; outside a scope it throws a
configuration error naming the service. Services are not reachable through a
generic string bag.

## 4. Scopes and disposal

- Singleton services are created once per app and disposed at close.
- Request-scoped providers live in the request scope and are disposed at request end.
- A singleton may not depend on a request-scoped provider (boot error).

## 5. Testing

```ts
const app = await createTestApp(Root, {
  replace: [{ token: Mailer, with: fakeMailer }],
});
```

Overrides are typed: replacing a `Mailer` with a non-Mailer is a compile error.

## 6. What this replaces

The current `defineService` returns a factory whose name is bound in a global
`WeakMap`, instantiated eagerly at boot, with no scopes or overrides
(`core/src/app/define-service.ts:72-134`). The greenfield design keeps the
developer-facing `defineService` idea but gives it explicit dependencies and a
real runtime.

## 7. Evaluation

| Criterion   | Assessment                                     |
| ----------- | ---------------------------------------------- |
| Boilerplate | one definition, dependencies explicit          |
| Inference   | injected deps and returned methods typed       |
| Testing     | token overrides without patching               |
| Runtime     | request path only touches precomputed closures |
| Composition | providers compose; services stay thin          |
