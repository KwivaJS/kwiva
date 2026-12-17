# Internal engines

> The major subsystems of the greenfield framework: responsibility, interface,
> implementation, lifecycle, errors, tests and performance notes.

## 1. HTTP kernel (`@kwivajs/http`)

**Responsibility.** Own the Bun request handler and the single dispatch path.
**Interface.** `createHttpServer(options): HttpServer` with
`handle(request)`, `listen(port)`, `close()`, `routes`.
**Implementation.** `Bun.serve` with a fetch handler compiled from the route table;
one pipeline; native Fetch objects; an error boundary.
**Data.** Compiled route table (radix tree + static map), per-route compiled
middleware chain, context factory.
**Init.** Routes registered by the app/kernel, then `compile()` freezes.
**Lifecycle.** Server is an app resource; `close` drains and stops.
**Errors.** One boundary → contract.
**Tests.** Router micro-benchmarks, pipeline parity HTTP/WS, 404/405, header merge.
**Performance.** Static fast path, one context allocation, one `next` per request.

## 2. Router

**Responsibility.** Match method + path to a compiled route.
**Interface.** `router.add(route)`; `router.match(method, path) → Match | Miss`.
**Implementation.** Per-method radix tree with static segment maps + top-level
static map; params allocated only on dynamic matches.
**Lifecycle.** Immutable after compile.
**Tests.** Precedence, encoded slashes, unicode, trailing slash, 405 set.
**Performance.** O(segments); static O(1).

## 3. Middleware runner

**Responsibility.** Execute a precompiled pre-pass chain with short-circuit.
**Interface.** `compileChain(steps): CompiledChain`; `run(chain, ctx) → CONTINUE | Response`.
**Implementation.** Index loop with one `next` closure per request.
**Errors.** Step name and route id in every failure.
**Tests.** Ordering across scopes, short-circuit, non-returning step, extension merge.
**Performance.** ≤ 10% overhead for 3 no-op steps.

## 4. Context factory

**Responsibility.** Build the typed request context cheaply.
**Interface.** `createRequestContext(request, route, app): HttpContext`.
**Implementation.** One object; prototype method table; lazy getters for
headers/cookies/body; a staged-header map created only on first write.
**Tests.** No `Response` allocated unless read; no closure per field; extension typing.
**Performance.** One allocation per request (plus params on dynamic routes).

## 5. Kernel (`@kwivajs/core`)

**Responsibility.** Compose an application instance.
**Interface.** `defineApp`, `createApp`, `AppInstance`.
**Implementation.** Config → discovery → modules → provider graph → context →
services → boot phases → resources.
**Data.** `AppDefinition`, `ModuleScope[]`, provider records, resource stack.
**Lifecycle.** State machine (`lifecycle-design.md`), reverse disposal.
**Errors.** Aggregated at boot; never throw from close.
**Tests.** Two instances in one process, overrides, disposal order.
**Performance.** Boot-only; no per-request work.

## 6. Discovery

**Responsibility.** Find units in default folders + explicit registration.
**Interface.** `discover(root, kinds): UnitRegistry`.
**Implementation.** Sorted file walk, dynamic import, per-kind `accept` predicate,
deterministic ordering.
**Errors.** Bad unit file names the file and expected shape.
**Tests.** Hidden files, duplicate names, module mirroring.
**Performance.** O(files) once; parallel imports.

## 7. Provider registry (DI)

**Responsibility.** Typed dependency graph with lifetimes.
**Interface.** `defineProvider`, `defineService`, `createScope`.
**Implementation.** Definition records → boot graph (indexes, dependency closures)
→ per-request plan.
**Lifecycle.** Singleton at app, request at scope, disposal reverse.
**Errors.** Missing token, cycle (full path), singleton→request violation.
**Tests.** Overrides, scopes, disposal, cycle messages.
**Performance.** Boot resolution; request instantiation is array-indexed.

## 8. Data/query engine (`@kwivajs/data`)

**Responsibility.** Model IR → typed query → SQL → rows → instances.
**Interface.** `defineModel`, `Post.query()`, `db.transaction`.
**Implementation.** Immutable query state; one Postgres grammar over Kysely;
processor executes and maps errors; hydrator builds instances.
**Lifecycle.** DB handle owned by app; transactions scoped.
**Errors.** Driver errors mapped to Kwiva codes.
**Tests.** Integration on PGlite; SQL snapshots; relation query counts.
**Performance.** No N+1; keyset iteration; no extra count.

## 9. Migrations

**Responsibility.** Versioned schema changes.
**Interface.** `defineMigration`, `migrate`, `migrateStatus`, `migrateDown`, `migrateGenerate`.
**Implementation.** Queue DSL → phases → ledger batches → transaction per migration
→ post-commit ops.
**Errors.** Capability errors name the server/extension required.
**Tests.** Fresh migrate, rollback all-or-nothing, drift generation.

## 10. Validation

**Responsibility.** Enforce Standard Schema at the HTTP boundary.
**Interface.** `splitInput`, `validateSections`.
**Implementation.** Split at boot; validate declared sections; fold issues.
**Tests.** Valibot + Zod parity; error shapes; type tests.

## 11. Events + jobs

**Responsibility.** One background execution model.
**Interface.** `defineEvent`, `emit`, `defineJob`, `dispatch`, `startWorker`.
**Implementation.** Instance-scoped bus; queued listeners dispatch jobs; async
queue engine contract; worker leases; one retry policy; scheduler.
**Lifecycle.** Owned by the app; drained at close.
**Errors.** Retry → failed registry → metrics.
**Tests.** Fake queue, fake events, durable integration, afterCommit.

## 12. Auth

**Responsibility.** Identity and authorization over a sealed engine.
**Interface.** `requireAuth`, `definePolicy`, `can`, `authorize`.
**Implementation.** Better Auth handler; one cookie helper; AuthScope in the runtime
scope; one precedence function.
**Tests.** Policy matrix, HTTP/MCP/panel parity, cookie flags.

## 13. Cache/KV store

**Responsibility.** Instance-scoped cache and KV over a small driver contract.
**Interface.** `cache.get/set/wrap/invalidateTags`; `kv.get/set`.
**Implementation.** Facade + Keyv adapter; memory driver without JSON; codec for
external drivers; batch/increment where supported.
**Tests.** Driver contract suite, TTL with fake clock, isolation, tags.

## 14. Storage

**Responsibility.** Files by disk with tenant safety.
**Interface.** `storage.put/get/...`.
**Implementation.** files-sdk sealed in one adapter; lazy disks; validated keys.
**Tests.** Traversal rejection, tenant isolation, fake.
