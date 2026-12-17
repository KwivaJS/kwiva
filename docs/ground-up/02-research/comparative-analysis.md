# Comparative analysis

> How the references differ, and which technique Kwiva should take from each.
> Versions verified 2026-12-10 where stated; architectural claims are analysis.

## The six dimensions that matter

| Dimension   | Laravel 13                    | NestJS 11                    | Hono 5              | Elysia 1.4/2rc                 | AdonisJS 7            | Nitro v2              |
| ----------- | ----------------------------- | ---------------------------- | ------------------- | ------------------------------ | --------------------- | --------------------- |
| Runtime     | PHP                           | Node (Express/Fastify)       | any Fetch           | Bun                            | Node                  | any (H3)              |
| HTTP core   | Symfony HTTP                  | adapter over Express/Fastify | Fetch-native        | Bun.serve native               | Node HTTP             | H3 event over Fetch   |
| Composition | container + providers         | module graph + DI            | middleware array    | plugin scopes + hooks          | container + providers | build-time routes     |
| Routing     | runtime collection, cacheable | decorators → router          | RegExp/Trie routers | compiled AOT                   | runtime router        | file-based → compiled |
| Validation  | request rules                 | pipes + class-validator      | external validators | schema-first (Standard Schema) | VineJS                | h3 validators         |
| Data layer  | Eloquent                      | TypeORM/Drizzle/Prisma       | none                | none                           | Lucid                 | none                  |

## What each is actually best at

- **Laravel**: cohesion. Every concept has a home and the same container backs HTTP,
  CLI, queue and tests.
- **NestJS**: explicit module boundaries and a named request lifecycle.
- **Hono**: the smallest complete HTTP model, plus router engineering that treats
  registration-time compilation as the core optimization.
- **Elysia**: AOT compilation, named hook phases, and end-to-end inference on Bun.
- **AdonisJS**: full-stack TypeScript conventions and a generator-driven project shape.
- **Nitro**: the server as a compile target: route discovery, config injection, and
  deployment presets at build time.

## The synthesis for Kwiva

Kwiva's identity is "batteries-included Bun-native application framework". The
references suggest a three-layer architecture:

1. **HTTP runtime (Hono/Elysia lessons)**: Fetch-native on Bun, compiled route table,
   composed middleware, small typed context, named hook phases.
2. **Application kernel (Laravel/Nest/Adonis lessons)**: modules with visibility,
   explicit typed providers with lifecycle scopes, a shared boot seam for HTTP, CLI,
   jobs and tests, two-phase initialization.
3. **Build-time/tooling layer (Nitro lessons)**: discovery and route-table generation
   at startup or build, config injection, generators, and a single Bun deployment
   target.

The majorities that Kwiva should reject are equally clear: runtime reflection-based
DI (Nest/Angular), active-record-only models (Laravel/Adonis), multi-platform runtime
abstraction (Nitro/Hono), and facade-first APIs (Laravel).

## Where Kwiva currently sits (from the manifests and the request path read so far)

- HTTP is delegated to Elysia, with a bespoke pipeline layered on top in
  `beforeHandle` (`packages/http/src/server/mount.ts`).
- The kernel is a custom composer (`packages/core/src/app/kernel.ts`) with a service
  bag and a plain-object context; there is no general container.
- Data is Kysely + PGlite + Bun.SQL behind a model DSL.
- Tooling is a large CLI that depends on nearly every package.

This is closer to the synthesis than a random codebase, but the HTTP engine has a
structural problem: two dispatch systems (Elysia's compiled router _and_ Kwiva's
beforeHandle pipeline), which the benchmark numbers confirm is the main cost. That is
analyzed in the current-state and performance documents.
