# Framework identity

> What Kwiva is, what it should be, and what it must refuse to become.
> Evidence: repository manifests and source (Verified); doctrine: Recommendation.

## 1. What Kwiva is today (Verified)

A batteries-included TypeScript application framework for Bun, shipped as a
monorepo of 18 packages:

- **HTTP**: `@kwivajs/http` on Elysia, with a Kwiva pipeline layered over it.
- **Data**: `@kwivajs/data` on Kysely + PGlite + Bun.SQL, with a model DSL,
  migrations, relations, search, factories and REST generation.
- **Kernel**: `@kwivajs/core` with `defineApp`, folder discovery, modules,
  config, context, errors, logger, cache/KV, collections and the model IR.
- **Application**: auth (Better Auth), client (Eden + TanStack Query), events,
  jobs (croner + pg-boss), mail (nodemailer + Resend), MCP, panel, storage,
  workflows, UI/UI kit.
- **Tooling**: `@kwivajs/cli`, and `@kwivajs/testing` as the integration hub.

Its stated shape (from the code itself): app code imports only `@kwivajs/*`;
every app-facing construct is a `defineX` factory with a `make:` generator;
engines are sealed inside the one package that wraps them; the `@kwivajs/*`
dependency graph is acyclic.

## 2. The identity statement

> **Kwiva is a Bun-native application framework that scales from a single
> typed HTTP handler to a modular, database-backed, full-stack application
> without changing its foundation.**

Three words carry the identity:

1. **Bun-native** — built on Bun's HTTP server, SQL, file, test and build
   primitives. Not "Bun-compatible". There is no Node compatibility layer in
   the hot path and no multi-runtime abstraction in v1.
2. **Application framework** — it owns the application, not just the request:
   modules, services, data, jobs, events, auth, tests, CLI. A router is not a
   framework.
3. **One foundation, two altitudes** — the lightweight HTTP experience and the
   structured application experience are the same runtime at different levels
   of composition. Not two frameworks in one repo.

## 3. Two altitudes, one foundation

|              | Lightweight                | Structured                                    |
| ------------ | -------------------------- | --------------------------------------------- |
| Entry        | `defineApp` + routes       | `defineApp` + modules/providers               |
| Mental model | Fetch handler with helpers | Laravel/Nest-shaped application               |
| Units        | functions                  | controllers, services, models, policies, jobs |
| DI           | none                       | explicit typed providers                      |
| Data         | optional                   | ORM + migrations                              |
| Cost         | one context per request    | same context, more precomputed wiring         |
| Escape hatch | add structure later        | drop to raw routes anywhere                   |

The architectural obligation: **the structured layer must be composed at
initialization, not interpreted per request.** A controller is not a runtime
class instantiation per call; it compiles into a route handler at boot. A
service is not resolved through reflection per request; it is a value in a
typed registry. This is the single most important constraint in the whole
design.

## 4. What Kwiva should refuse to become

- **A Laravel clone.** PHP idioms (facades, active record as the only model,
  global container) do not survive contact with TypeScript inference or
  multi-instance processes.
- **A NestJS clone.** Decorator metadata and runtime reflection are the exact
  cost Kwiva can avoid.
- **An Elysia wrapper.** Elysia is an engine to seal, not the product.
- **A meta-framework.** No file-system-driven pages framework, no Vite
  integration as the core story, no deployment presets for 15 platforms.
- **A micro-framework.** Hono already exists; Kwiva's reason to exist is the
  application layer above the request.
- **A kitchen sink.** Every package must justify itself at v1; a half-built
  package is worse than an absent one.

## 5. Audiences

1. **Product teams** that want one framework for API + data + jobs + auth +
   pages, with strong conventions.
2. **TypeScript engineers** who want end-to-end inference from route contract
   to client without codegen or decorators.
3. **Performance-sensitive teams** who will not accept a framework tax on a
   plain JSON endpoint.

## 6. Product pillars

1. **Typed end to end.** The contract is declared once and flows to handler,
   client, OpenAPI, and tests.
2. **Conventional by default, explicit by exception.** Discovery handles the
   common case; additive registration handles everything else.
3. **Fast by construction.** Route tables, middleware chains and schemas are
   compiled at startup; the request path allocates only what it needs.
4. **Batteries included, engines sealed.** One `@kwivajs/*` package per engine;
   app code never imports the engine.
5. **Testable without a port.** An app can boot and serve in-process.
6. **Bun through and through.** One runtime, one package manager, one test
   runner, one build.

## 7. Success criteria for v1

- A minimal JSON API is < 30 lines and within 1.5× of raw `Bun.serve` on a
  plaintext benchmark (budget; see `06-performance/`).
- A structured app with controllers, services, DI, ORM and auth boots from the
  same `defineApp` and adds no per-request container lookups.
- Every public construct has a `defineX`, a generator, a type test, and docs.
- Two independent applications can boot in one process without sharing
  mutable state.
- `bun run ci` is the only gate a contributor needs.

## 8. Open identity questions

- **Q1.** Is the UI/page layer part of the framework's identity or a companion
  product? Current package set says part; the "API-first" audience says
  companion.
- **Q2.** Is Postgres the only supported production database in v1? Current
  code is Postgres-shaped (search, JSONB, DDL capabilities).
- **Q3.** Does "batteries included" include the Panel/admin product at v1?
