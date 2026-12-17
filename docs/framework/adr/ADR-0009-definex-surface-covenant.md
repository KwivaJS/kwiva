---
title: ADR-0009 — App-facing surface: defineX factories, sealed engines, acyclic packages
status: Accepted — amended by ADR-0013 (2026-10-01), ADR-0139 (2026-12-06)
date: 2026-09-19
scope: full framework
---

> **Amended by ADR-0139 (2026-12-06).** A construct is `defineX`-eligible only
> when it has all four of: an app-facing declaration, runtime semantics, a
> `kwiva make:*` generator, and a default discovery folder. If any is missing,
> it ships as a type or a `configureX`/config section instead. `defineConfig`
> (a plain section) and `defineContract` (a plain module) are the two named
> exceptions. Four existing composite factories — `defineApp`, `defineRoute`,
> `defineIsland` and `defineSubscriber` — are grandfathered: they declare an
> app-facing value but have no standalone generator or default folder. New
> constructs after this amendment must pass the full test. The public catalog
> is enumerated by the `defineX` allowlist gate and published in
> `docs/framework/api-reference.md`; the factory pair remains the definition of
> done.

> **Amended by ADR-0013 (2026-10-01).** The factory list drops
> `defineClient`; `defineDatabase`, `defineAuth`, and `defineLayout` never
> appear here and are removed from the surface (config sections and folder
> conventions replace them). For discovered units (models, controllers,
> middleware, services, policies, pages, jobs, events, tasks, commands),
> the register step in the definition of done means _lived in its default
> folder_ — explicit `defineApp` arrays are additive for units outside the
> app tree. Field references additionally accept snake_case column strings
> typed by Kysely (ADR-0013 D5).

# ADR-0009 — App-facing surface: defineX factories, sealed engines, acyclic packages

## Context

Kwiva's contract to applications is its public surface. That surface must be
small, stable, discoverable, and additive: everything an app imports resolves
under `@kwivajs/*`, every construct is built through a factory, and the package
graph stays acyclic so build order, independent publishing, and consumer
upgrades remain predictable. Engine selection must also remain an internal
matter so the framework can evolve beneath stable APIs.

## Decision

The framework covenant has three parts.

1. **`defineX` factories.** Every public construct ships a `defineX` factory —
   `defineApp`, `defineController`, `defineMiddleware`, `defineService`,
   `defineModel`, `defineMigration`, `defineSeeder`, `definePage`,
   `defineJob`, `defineEvent`, `defineTask`, `defineMail`,
   `defineCommand` — each paired with a `kwiva make:` generator. A construct
   that is app-facing but lacks either the factory or its generator is out of
   scope for a release; the pair is the definition of done.

   All factories use **convention-based naming**: the `const` declaration **is**
   the construct's identity — no string name argument is passed to the factory.
   The const reference is the single source of truth for the construct's name
   across the framework. **Const names must end with the construct type suffix**
   (except `defineModel`, which uses the entity name):

   ```ts
   const Post = defineModel((f) => ({ ... }))            // entity name — no suffix
   const PostsController = defineController({ ... })     // suffix: Controller
   const AuthMiddleware = defineMiddleware((ctx, next) => ...)  // suffix: Middleware
   const PostsService = defineService(({ context }) => ({ ... }))  // suffix: Service
   const PostPolicy = definePolicy({ ... })              // suffix: Policy
   const SendEmailJob = defineJob({ ... })               // suffix: Job
   const CleanupTask = defineTask({ ... })               // suffix: Task
   const MessagePostedEvent = defineEvent((f) => ({ ... }), { ... })  // suffix: Event
   const WelcomeMail = defineMail({ ... })               // suffix: Mail
   const ServeCommand = defineCommand({ ... })           // suffix: Command
   ```

   Each `defineModel` provides a **fluent, typed query builder** directly on
   the const (no `.repository`), using typed field callbacks (`f => f.field`)
   or snake_case column strings typed by Kysely (ADR-0013 D5). Each
   `defineModel` also automatically exposes
   CRUD REST endpoints at `/api/{pluralized-model-name}`:
   - `GET /api/posts` — list
   - `GET /api/posts/:id` — get
   - `POST /api/posts` — create
   - `PATCH /api/posts/:id` — update
   - `DELETE /api/posts/:id` — delete

2. **Sealed engines.** Each engine beneath the framework — Elysia
   (ADR-0011), Eden Treaty and TanStack Query (ADR-0012),
   Kysely/PGLite/Bun.SQL (ADR-0010), evlog
   (ADR-0004), and any engine added later — is imported only
   inside the single
   `@kwivajs/*` package that wraps it. Application code and other framework
   packages import the wrappers, never the engines. The dependency scan in
   `test/functionality/engine-imports.test.ts` (the engine-seal gate) enforces
   the seal and fails the build if a wrapper is bypassed.

3. **Acyclic package graph.** The `@kwivajs/*` package dependency graph is
   strictly acyclic. The graph gate in `test/functionality/graph.test.ts`
   enforces it; shared contracts live in the lowest common package (mostly
   `@kwivajs/core`) so a near-cycle is broken by extraction, never by a circular
   import.

## Rationale

- Apps pin their knowledge to the factory surface, which stays stable while
  engines and internals move.
- Engine swaps remain one-package changes, and independent semver stays honest
  because one package's internals never leak into another's public behavior.
- Acyclic direction keeps build order, publishing, and the framework's
  dependency graph reviewable at a glance.
- Convention-based naming eliminates string duplication and prevents name
  mismatches between the variable and its identity.
- Suffix conventions make construct types instantly recognizable in any file.
- Auto-generated CRUD endpoints eliminate boilerplate for standard data access.

## Consequences

- The public surface grows only through new `defineX` factories, keeping the
  model IR frozen and additive-only.
- New engines require an ADR plus a wrapper package before app code can use
  them; the gates make bypassing the convention a build failure.
- Dependency direction stays predictable across all feature areas (http, data,
  auth, client, ui, cli), which the plan and milestone reviews rely on.
- Contribution and review follow one rule of thumb: app-facing means
  factory-first, engine-bound means wrapper-only.
