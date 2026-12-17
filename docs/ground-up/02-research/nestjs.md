# NestJS 11 (verified current major via docs.nestjs.com, 2026-12-10)

> Part of the independent ground-up analysis. Extracts architectural technique.

## What NestJS is

A progressive Node.js framework whose central idea is an **application module graph**
resolved by a dependency-injection container, with cross-cutting concerns expressed as
ordered execution phases around handlers. It is Angular's architecture applied to the
server. (Verified: docs.nestjs.com states "Version 11".)

## Architecture, layer by layer

### 1. Modules as the composition unit

Every application is a tree rooted at `AppModule`. A module declares:

- `imports` — other modules whose exported providers are visible,
- `providers` — things the container instantiates,
- `controllers` — inbound adapters,
- `exports` — providers visible to importers.

Encapsulation is real: a provider that is not exported cannot be injected elsewhere.
Dynamic modules (`forRoot`/`forFeature`) let a module return a configured module at
import time. Global modules skip repeated imports.

Lesson for Kwiva: **module boundaries should be enforced by visibility rules, not by
folder convention alone.** Nest's module graph is essentially an explicit dependency
graph for the application.

### 2. Dependency injection

- Constructor injection; metadata emitted by decorators (`@Injectable()`,
  `@Controller()`), read at runtime by the container.
- Injection tokens: class, string, symbol.
- Scopes: singleton (default), request, transient.
- Custom providers: `useClass`, `useValue`, `useFactory`, `useExisting`.
- Circular dependencies are detected and resolved with `forwardRef`.
- Providers resolve lazily; request-scoped providers propagate scope up the graph.

The heavy cost is **runtime metadata + reflection**. Decorators emit `design:paramtypes`
and the container introspects them. This is acceptable in Node, but in Bun with
TypeScript-first frameworks it is exactly the machinery Kwiva can avoid by using
explicit factory functions.

### 3. Controllers, routes and the execution context

Controllers are classes with route decorators. Per request Nest runs an ordered
chain of enhancers:

1. middleware (Express-style, outside the method),
2. guards (may the request proceed?),
3. interceptors (wrap before/after),
4. pipes (transform/validate params),
5. the handler,
6. interceptors unwind,
7. exception filters (errors).

`ExecutionContext` abstracts HTTP/RPC/WS so guards/interceptors survive transport
changes. `Reflector` reads attached metadata.

Lesson: **cross-cutting concerns need a defined order and a context object**, not an
undifferentiated middleware list. Kwiva's pipeline should name phases clearly.

### 4. Platform adapters

`NestFactory.create(AppModule, new ExpressAdapter())` binds the framework to an HTTP
adapter (`ExpressAdapter`, `FastifyAdapter`, `NodeAdapter`). The adapter translates
Nest's HTTP abstraction to the underlying library.

Lesson: adapters are useful only when multiple platforms are a real requirement.
Kwiva is Bun-first; a single well-designed Bun adapter beats a platform abstraction
that exists for hypothetical portability.

### 5. Testing

`Test.createTestingModule({ imports, providers }).overrideProvider(X).useValue(mock)`
is the testing payoff of the module/DI design: you can replace any unit without
patching imports.

Lesson: **testability is a design constraint on the container**, not an afterthought.

## Why Nest's approach works

- Explicit module graph → navigable large apps.
- DI tokens → replaceability in tests.
- Ordered enhancer phases → predictable cross-cutting behavior.
- Decorator metadata → low ceremony at call sites.

## Trade-offs to reject or adapt

- Decorators + `reflect-metadata` require runtime reflection, experimental TS
  settings, and hurt type inference at boundaries.
- Classes as the only unit shape force boilerplate for tiny providers.
- Request-scoped DI services propagate scope through the whole graph and can silently
  make many providers request-scoped.
- The module graph can become a second architecture that drifts from the folder tree.

## What Kwiva should adopt / adapt / reject

| Decision | Item                                                       | Why                       |
| -------- | ---------------------------------------------------------- | ------------------------- |
| Adopt    | Module visibility (imports/exports) semantics              | Meaningful boundaries     |
| Adopt    | Named execution phases (guard → pipe → handler → filter)   | Predictability            |
| Adopt    | Override-based testing                                     | Fast isolation            |
| Adapt    | DI token container → explicit factory registry with scopes | No reflection             |
| Adapt    | Dynamic modules → `defineModule({ configure })` functions  | Config at definition time |
| Reject   | Decorator metadata as the DI mechanism                     | Compiler + inference cost |
| Reject   | Platform-adapter abstraction for v1                        | Bun-only identity         |

## Sources & verification

- Version: docs.nestjs.com ("Version 11"), fetched 2026-12-10.
- Architecture: official NestJS documentation concepts (modules, providers,
  controllers, enhancers, adapters). Not source-verified in this session.
