# Laravel 13 (verified current major, released 2026-03-17)

> Part of the independent ground-up analysis. This document extracts architectural
> technique, not features. Verification status is stated per claim.

## What Laravel is

A PHP application framework built around a service container, service providers,
facades, a router/kernel, and Eloquent ORM. Laravel 13 continues the annual cadence:
explicit request-forgery protection, attributes on controllers/jobs, queue routing,
JSON:API resources, vector search. (Verified: laravel.com/docs/releases, 13.x.)

## Architecture, layer by layer

### 1. Bootstrap and lifecycle

`public/index.php` requires the Composer autoloader, then `bootstrap/app.php`, which
builds an `Application` (the container) and returns it. The HTTP kernel receives a
`Request`, sends it through global middleware, dispatches to the router, and returns
a `Response`; `$response->send()` writes it. Console and HTTP share the same
application container but different kernels.

Architectural lesson: **one container, multiple entry kernels** (HTTP, console,
queue). Entry points are thin; composition lives in bootstrap.

### 2. Service container

- Binding forms: `bind` (fresh), `singleton`, `scoped`, `instance`, aliases,
  contextual binding, tagged bindings, extenders.
- Resolution is lazy: a provider registers definitions; the container resolves them
  on first request, caching singletons.
- Constructor injection via reflection; method injection at call time.
- Facades are static proxies that resolve a name from the container and forward
  calls (`Cache::get()` → `app('cache')->get()`), giving readable syntax at the cost
  of hidden dependencies.

Relevant to Kwiva: the container's _value_ is not magic. It is (a) a named registry,
(b) lazy instantiation, (c) lifecycle scopes, (d) test-time swap. Laravel pays for
reflection-based autowiring; TypeScript can get most of this with explicit factories.

### 3. Service providers

Two phases: `register()` (bindings only; no use of other services) then `boot()`
(runs after all providers registered, may use any binding). Deferred providers load
only when one of their bindings is requested. This two-phase contract is the reason
Laravel's initialization is predictable.

### 4. Routing and middleware

- Routes are registered into a `RouteCollection`; the router matches method + URI,
  builds a `Route`, runs the gathered middleware pipeline (an onion of closures
  resolved from the container), then invokes the controller action.
- Route groups carry shared attributes (prefix, middleware, name, controller).
- Middleware can be global, grouped, route-level, or sorted by priority.
- Route caching (`route:cache`) serializes the compiled route collection so
  production startup skips registration; this is a **precompute at build time**
  technique.

### 5. Request/response and validation

`Request` wraps PHP superglobals; `Response` subclasses handle JSON, redirects,
downloads, streams. Validation is a first-class component: rules declared on the
request, errors collected in a session, `FormRequest` classes encapsulate
authorization + validation. Authorization gates/policies run separately.

### 6. Eloquent ORM

Active Record: each model instance knows its row and its connection. Query building
is delegated to the query builder; relations are methods returning relation objects
with lazy/eager loading (`with`), and models carry lifecycle events. Developers
trade purity for ergonomics: the model is simultaneously schema metadata, query
entry point, row object, relation owner, and serialization unit.

### 7. Events, jobs, scheduling, cache

- Events are synchronous dispatch by default; `ShouldQueue` listeners go through
  the queue.
- Jobs are classes dispatched to queue connectors; workers pull and execute.
- The scheduler is a single cron entry that evaluates a schedule definition each
  minute.
- Cache stores share a `Store` contract with array/file/database/redis drivers.

### 8. CLI and code generation

Artisan is a Symfony Console application inside the same container. Generators emit
stubs; the stub files are part of the developer contract. Commands are resolved from
the container, so a command can depend on services.

## Why Laravel feels cohesive

1. **One container and one bootstrap** shared by HTTP, console, queue and tests.
2. **Convention-based discovery** (controllers, policies, middleware aliases) with
   explicit escape hatches.
3. **Every concept has a first-party home**: validation, mail, queue, events, cache,
   storage, auth, scheduler.
4. **Facades + helpers** give short, readable call sites.
5. **The docs and the code share vocabulary**; generated stubs look like framework code.

## Trade-offs to reject

- Facades hide dependencies and defeat static analysis; TypeScript can infer better.
- Reflection autowiring is slow at boot and opaque at failure; prefer explicit factories.
- Active Record couples persistence, relations, serialization and lifecycle in one
  object; it gets hard to test and grows unbounded.
- Runtime route registration is wasted work in production; Laravel itself caches routes.
- A single global container encourages ambient state; Kwiva must support multiple app
  instances in one process.

## What Kwiva should adopt / adapt / reject

| Decision | Item                                                    | Why                                      |
| -------- | ------------------------------------------------------- | ---------------------------------------- |
| Adopt    | Two-phase provider boot (register → boot)               | Predictable initialization order         |
| Adopt    | Route precomputation for production                     | Move work to startup/build               |
| Adopt    | One boot seam shared by HTTP/CLI/jobs/tests             | Consistency of app composition           |
| Adapt    | Container → explicit typed registry with lazy factories | Keep DI value, drop reflection           |
| Adapt    | Generator stubs as contract                             | `make:*` ergonomics without hidden magic |
| Reject   | Facades as the primary API                              | Type inference and explicit imports      |
| Reject   | Active Record as the only model shape                   | Keep a separate query builder            |

## Sources & verification

- Version and release facts: laravel.com/docs/releases (fetched 2026-12-10).
- Architecture claims: documented Laravel architecture; not re-verified against
  Laravel source in this session. Treat exact class names as stable public concepts,
  not line-level evidence.
