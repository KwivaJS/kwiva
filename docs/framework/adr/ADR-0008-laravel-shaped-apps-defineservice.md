---
title: ADR-0008 — Laravel-shaped applications with defineService
status: Accepted
date: 2026-09-19
scope: framework convention, @kwivajs/cli
---

# ADR-0008 — Laravel-shaped applications with defineService

## Context

Business logic needs a stable home with clean boundaries from request plumbing,
and apps benefit from a predictable directory layout so teams, generators, and
docs agree on where every construct lives. Routing middleware and controllers
should stay thin; the compute that makes them meaningful (queries, commands,
domain invariants) belongs in one reusable layer.

## Decision

Kwiva applications follow a **Laravel-shaped layout**, and business logic is
expressed through the **`defineService`** construct.

Layout:

- `bootstrap/app.ts` — bootstraps the app through `defineApp`.
- `src/app/models/` — `defineModel` declarations (with built-in CRUD at
  `/api/{pluralized-name}`).
- `src/app/http/controllers/` and `src/app/http/middleware/` — the request
  surface (`defineController`, `defineMiddleware`).
- `src/app/services/` — business logic behind `defineService`.
- `src/ui/pages/` — page definitions (`definePage`, layouts).
- `src/database/` — migrations, seeders, and factories.

`defineService(({ context }) => ({ methods }))` is the unit of business
logic: a named collection of methods bound to app context (repositories,
session, queue, logger). The const name **is** the service identity — no string
name argument. Const names must end with `Service` suffix. Controller handlers
call service methods and declare their own `{ input, output, middleware }`
contracts; services stay route-agnostic and are reused across controllers,
tasks, tests, and CLI commands.

```ts
const PostsService = defineService(({ context }) => ({
  async list(query) {
    return Post.where((f) => f.published, true).get();
  },
  async create(input) {
    return Post.create(input);
  },
  async get(id) {
    return Post.findOrFail(id);
  },
  async update(id, input) {
    return Post.findOrFail(id).then((p) => p.update(input));
  },
  async remove(id) {
    return Post.findOrFail(id).then((p) => p.delete());
  },
}));
```

## Rationale

- A single layout convention makes the framework, generators, and docs mutually
  reinforcing: an app scaffolded by `kwiva create` matches every example.
- Business logic outside request plumbing is directly unit-testable without HTTP
  harnesses.
- Thin controllers plus typed service methods keeps review, testing, and reuse
  straightforward as apps grow.

## Consequences

- New contributors learn one map of the app and can find any construct instantly.
- Services are the primary place for transactional units; controllers assemble
  HTTP behavior from them.
- Generators (`kwiva make:service`, `kwiva make:controller`) emit this layout by
  default, so apps stay consistent even when hand-built.
