# Dependency injection

> Designed independently. Current state: an eager service bag with no scopes
> (`docs/ground-up/01-current-state/architecture-analysis.md` §4-5).

## 1. What DI must actually deliver

From the reference study, the value of a container is exactly four things:

1. **Named registration** of implementations.
2. **Lazy instantiation** (build only what is used).
3. **Lifetime management** (singleton, request, transient) with disposal.
4. **Test-time replacement** by token.

Everything else (decorators, reflection, global container) is cost, not value.

## 2. Options evaluated

| Approach                                                    | Pros                                         | Cons                                                                                    | Verdict                   |
| ----------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------- |
| Full reflection container (Nest/Angular style)              | low ceremony at call sites                   | needs decorators + `reflect-metadata`, slow boot, poor inference, experimental TS flags | **reject**                |
| String-token service locator (Laravel facades)              | familiar, flexible                           | untyped, hidden deps, no autocomplete                                                   | **reject**                |
| Eager service bag (current)                                 | simple                                       | no laziness, no scopes, no overrides, init-order bugs                                   | **insufficient**          |
| Explicit composition (functions passed in)                  | maximally typed, zero magic                  | boilerplate grows with app size                                                         | **keep as the basis**     |
| Typed provider registry with explicit factories + lifetimes | typed, lazy, scoped, testable, no reflection | needs a small runtime                                                                   | **adopt**                 |
| Build-time graph generation                                 | fastest boot                                 | tooling complexity, less dynamic                                                        | **defer as optimization** |

## 3. Chosen model: typed provider registry

A provider is a definition record:

```ts
const InvoiceService = defineProvider({
  lifetime: "singleton", // "singleton" | "request" | "transient"
  inject: { db: Database, mailer: Mailer }, // explicit dependencies
  use: ({ db, mailer }) => new InvoiceService(db, mailer),
  dispose: (service) => service.close(), // optional
});

// Value and factory forms
const Config = defineValue(config);
const Clock = defineProvider({ use: () => new SystemClock() });
```

Resolution:

- Tokens are the definition objects themselves (a class or a branded value).
  There are no strings and no reflection.
- `inject` names are resolved from the module scope at boot, producing an
  immutable dependency graph.
- A consumer receives dependencies explicitly through its `use` function or a
  handler's parameters. No ambient `container.get()` inside business logic.

## 4. Lifetimes

| Lifetime  | Instances       | Where stored           | Disposal                   |
| --------- | --------------- | ---------------------- | -------------------------- |
| singleton | one per app     | app scope              | reverse order at app close |
| request   | one per request | request scope (in ctx) | at request end             |
| transient | per resolution  | caller-owned           | caller or scope            |

Rules:

- A singleton may not depend on a request-scoped provider (compile error at boot).
- A request-scoped provider may depend on singletons and other request providers.
- Request scopes are created once per request from a precomputed plan; a provider
  is instantiated at most once per request.
- Transient providers are discouraged in the hot path and flagged in `route:list`.

## 5. Resolution timing

The graph is resolved at boot:

- Each provider gets an index and a list of dependency indexes.
- Singletons are instantiated lazily on first use by default; `eager: true`
  instantiates at boot.
- Request-scoped providers are instantiated by a generated `createRequestScope()`
  that walks only the providers the route actually needs (route → handler →
  dependencies closure, computed at boot).
- Per-request cost is an array lookup/assignment, not a map lookup by token.

Circular dependencies are detected at boot with the full cycle path; there is no
`forwardRef` escape hatch (if a cycle is real, the design is wrong).

## 6. Modules and visibility

- A provider belongs to a module.
- Only exported providers are resolvable from importing modules.
- The root module implicitly exports.
- A provider may be overridden in tests regardless of visibility.

## 7. Testing

```ts
const app = await createTestApp(Root, {
  replace: [
    { token: Mailer, with: fakeMailer },
    { token: Clock, with: () => new FrozenClock("2026-01-01") },
  ],
});
```

Overrides are typed: replacing `Mailer` with a non-Mailer is a compile error.
No `overrideProvider("string")` and no runtime-only failure.

## 8. Disposal and failure

- Each instance's disposer is registered when it is created.
- App close disposes in reverse creation order, aggregating errors.
- A failed factory aborts boot; already-created instances are disposed.
- A failed disposer is logged and the remaining disposers still run.

## 9. Relationship to the lightweight experience

The provider registry is part of the application layer, not the HTTP runtime.
A lightweight app never imports it. The HTTP engine receives plain handlers and
middleware; if a handler is defined in a structured app, the compiler has already
closed over its dependencies.

This is the key to the two altitudes: **DI is a build-time concern that produces
ordinary functions**. The request path does not know a container exists.

## 10. What this design rejects

- Decorators and `reflect-metadata`.
- String tokens and a global container.
- Constructor parameter introspection.
- Request-scoped propagation by proxy magic.
- A service locator reachable from anywhere (`ctx.services["anything"]`).
- `forwardRef` circular resolution.

## 11. Open questions

- **Q-D1.** Do we need `transient` at all in v1? (Probably only for per-call stateful helpers.)
- **Q-D2.** Should provider tokens be classes, branded objects, or both? (Classes give the best IDE story; branded values cover interfaces.)
- **Q-D2.** Is a build-time generated graph worth it for v1? (Defer until startup is measured as a problem.)
