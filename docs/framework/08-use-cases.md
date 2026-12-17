# 08 — Use cases

The framework's contracts are shaped by the products built with it. These are
the use cases the docset and plan optimize for.

## 1. A full-stack CRUD product (canonical)

A team builds a small product: typed models, an RPC API, business logic in
services, and a handful of pages.

- `defineModel` + migrations + seeders give a schema and data with a fluent
  typed query builder (`Todo.where(f => f.done, true).get()`) and auto-exposed
  CRUD at `/api/posts`.
- `defineService(({ context }) => ({ ... }))` holds the logic.
- `defineController` exposes custom routes beyond CRUD with `input`/`output`.
- The `client` singleton gives `client.PostsController.get(id)` and the data
  hooks.
- `definePage` renders views in the same process.
- The `kwiva` CLI scaffolds, migrates, seeds, tests, and ships.

Measured by: time from `kwiva create` to a working read/mutate page.

## 2. A headless API

A mobile app or third party consumes only the RPC surface.

- Routes are exposed with typed contracts; the client types are published for
  consumers.
- Auth is session-based with `requireAuth` and policies.
- Jobs and tasks handle work beyond the request (emails, imports, reports).

Measured by: contract stability, endpoint clarity via `route:list`, and how few
lines the API-only app needs.

## 3. A team that standardizes on controllers

A team relies on the unified `const PostsController = defineController(options)`
signature, filling `prefix`, `middleware`, and the `routes(api)` builder as the
controller needs them (ADR-0007). Middleware stacks and policy checks stay
visible in one file per controller; every file opens the same way.

Measured by: onboarding speed and review clarity across many files.

## 4. A team with compact controllers

Small controllers use the exact same signature with a minimal options object —
a single route builder, leaving prefix and middleware out. Conciseness comes from
content, not from a second spelling, so a codebase can grow a route file into a
resource without reshaping it.

Measured by: one-liner routes staying readable and the guarantees (types,
middleware, prefix, route ids) holding in the compact form as well.

## 5. A developer learning the framework

They start from the executive summary, run `kwiva create`, and follow the
generated app. Every generator matches the docset, and every construct is a
factory, so the tutorial in the docs and the scaffolded code agree verbatim.

Measured by: the generated app running without edits.

## 6. A team migrating existing business logic

They keep their logic and express it through `defineService`, placing each unit
of compute in a testable, route-agnostic home (ADR-0008). Controllers become
thin shells that declare contracts and delegate.

Measured by: services testable without HTTP scaffolding.

## 7. An operational product

Structured logging (ADR-0004), sessions, background jobs, and scheduled tasks
are native: the same app uses `defineJob` and `defineTask` for mail, imports,
and nightly reports, with the logger carrying request/job context end to end.

Measured by: correlation between logs and work units.

## Priorities

Use cases 1, 2, and 5 anchor the milestone plan (M0–M8): foundation, core
runtime, API, client, auth, UI, jobs/tasks, then release candidate. Cases 3, 4,
6, and 7 shape feature details at their milestones rather than reordering them.

## 8. A realtime application

A team builds a chat, notification, or live dashboard product that needs
bidirectional communication.

- `api.ws('/:roomId', { handler: async function* ({ input, session }) { ... } })`
  declares a WebSocket route with typed input and async generator events.
- Presence tracking handles join/leave lifecycle across connected clients.
- `channel('posts').policy(...)` and `broadcast()` provide pub/sub patterns
  for server-side event emission.
- The typed client connects over WebSocket; `useWsSubscription` and
  `useConnectionState` hooks handle reconnection and error surfacing in the UI
  layer.

Measured by: time from route declaration to a working multi-client subscription
with presence.

## 9. A solo builder or small team (indie hacker)

One developer, or two or three, wants to ship a real product without becoming
an integrator: no weeks spent choosing and gluing an HTTP layer, an ORM, an
auth system, a UI renderer, a job runner, a mailer and a test harness.

- One `kwiva new` scaffold is immediately runnable, and `defineApp` is the only
  wiring file.
- Convention-based discovery means new features are new files in known
  folders, not edits across a registration graph.
- Typed contracts keep the server and the client honest as one person
  refactors quickly.
- Background jobs, mail, storage, notifications, audit and MCP are already in
  the box, so scope grows without adding infrastructure.
- Defaults are hermetic (in-memory database and queue in tests), so a laptop
  runs the same suite as CI.
- The architecture is built to scale past the founder: modules, policies,
  durable workflows and sealed engines mean the product does not need a rewrite
  when the team grows.

Measured by: time from an idea to a deployed product with tests, and how little
infrastructure the first version needs.

## Priorities revisited for small teams

Use cases 1, 2, 5 and 9 anchor the product promise: a small team gets the full
stack (API, client, UI, auth, jobs, workflows) with one toolchain and one
consistent shape, while cases 3, 4, 6, 7 and 8 shape the details that matter as
the codebase grows.
