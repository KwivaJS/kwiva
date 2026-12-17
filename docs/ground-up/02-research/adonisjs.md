# AdonisJS 7 (verified current major: 7.7.2, released 2026-11-30)

> Part of the independent ground-up analysis. AdonisJS is the closest full-stack
> analogue to Kwiva in the TypeScript world.

## What AdonisJS is

A TypeScript-first MVC application framework: HTTP server, router, controllers,
middleware, IoC container, providers, Edge templates, Lucid ORM, VineJS validation,
Ace CLI, auth, mail, queues, storage. Version 7 (Feb 2026) is an incremental upgrade
over 6 with end-to-end type safety, new starter kits, zero-config OpenTelemetry, and
a rewritten DX. (Verified: adonisjs.com/blog/v7 and docs releases, fetched 2026-12-10.)

## Architecture

### 1. Application and container

`Application` is both the runtime root and the service container. `bin/server.ts`
boots a web or console entry; `start/env.ts` validates environment variables at
startup; `adonisrc.ts` declares providers, commands, preload files and directories.

Providers follow a two-phase pattern (`register` → `boot`) like Laravel. Resolution is
via `container.make()`, constructor injection with `@inject()` in v7, or
`container.resolve`. Bindings can be singletons or transient.

### 2. HTTP layer

- Router with route groups, resources, middleware, named routes.
- Middleware can be global, named groups, or route-level; server middleware runs
  before the router.
- Controllers are classes resolved from the container.
- `HttpContext` bundles request, response, logger, container, auth.
- Exception handler maps errors to responses.

### 3. Lucid ORM

Active Record-flavoured: models extend `BaseModel`, define columns through
decorators or static properties, relations are methods, query builder chaining,
eager loading, serializers, migrations and factories. It sits on Knex (historically)
with a query builder abstraction.

### 4. Validation

VineJS: schema-based validation with a compiler, typed output, custom rules, error
reporters. Validation is applied in controllers or via a dedicated validator class.

### 5. CLI

Ace: commands are classes in `commands/`, registered in `adonisrc.ts`, resolved from
the container. Generators (`node ace make:controller`) emit stubs mirroring the
framework's conventions.

### 6. Conventions

The directory layout (`app/`, `config/`, `start/`, `database/`, `resources/`, `tests/`)
is enforced by generators and documented as the framework's shape. This is Laravel's
cohesion translated to TypeScript.

## What AdonisJS teaches

1. **A full-stack framework can stay TypeScript-native.**
2. **rc/start/config conventions reduce decision fatigue** and make generators coherent.
3. **Container + providers + lifecycle** is a proven application architecture.
4. **Validation and env validation at startup** prevent a class of production failures.
5. **A CLI that resolves through the container** keeps tooling and runtime consistent.

## Trade-offs

- Active Record couples concerns (same as Eloquent).
- Container magic can hide dependency graphs; decorators add metadata cost.
- Full-stack defaults (Edge, sessions) can feel heavy for API-only apps.
- Monorepo-wide coupling to the framework's own packaging.

## What Kwiva should adopt / adapt / reject

| Decision | Item                                                        | Why                      |
| -------- | ----------------------------------------------------------- | ------------------------ |
| Adopt    | Project conventions + generators as contract                | Cohesive DX              |
| Adopt    | Startup env validation                                      | Fail fast                |
| Adopt    | Two-phase providers                                         | Predictable boot         |
| Adapt    | Container → typed registry, request scope only where needed | Performance              |
| Adapt    | Lucid ergonomics over an explicit query builder             | Keep Kysely core         |
| Reject   | Decorator-driven metadata                                   | Type inference cost      |
| Reject   | Rails-style MVC as the only shape                           | Support lightweight apps |

## Sources & verification

- Versions: adonisjs.com/blog/v7, docs.adonisjs.com releases, latestat.com (7.7.2),
  fetched 2026-12-10.
- Architecture: official AdonisJS v6/v7 documentation concepts; not source-verified in
  this session.
