# Architectural decisions

> The decisions that define the proposed architecture. Each is a record:
> context, decision, consequences, alternatives rejected.

## AD-G1. Kwiva owns HTTP dispatch on Bun

**Context.** The current design layers the entire Kwiva pipeline inside Elysia's
`beforeHandle`, producing two dispatch systems and a measured 1.9–2.8× gap.
**Decision.** Kwiva owns the fetch handler on `Bun.serve` and its router.
**Consequences.** One pipeline, Kwiva-controlled precedence, reachable budgets;
Kwiva must own body parsing edge cases, WebSocket upgrade and OpenAPI integration.
**Alternatives.** (a) Keep Elysia and use only its native lifecycle (smaller change,
still an engine dependency); (b) adapter abstraction over multiple servers
(rejected: no multi-runtime requirement).

## AD-G2. Fetch-native, Bun-first, no runtime abstraction

**Context.** Bun provides Request/Response, WebSocket, SQL, files, tests.
**Decision.** Use them directly; no Node compatibility layer, no platform adapter in v1.
**Consequences.** Bun lock-in, rewarded by simplicity and speed.
**Alternatives.** Hono-style multi-runtime core (rejected: portability is not a goal).

## AD-G3. Typed provider registry, not a reflection container

**Context.** Nest/Angular-style DI requires decorators + metadata + reflection.
**Decision.** Providers are definitions with explicit `inject`, `use`, lifetime and
disposal; resolution is a boot-time graph.
**Consequences.** Slightly more verbose call sites, far better inference, speed and
failure messages.
**Alternatives.** Full container (rejected), eager bag (rejected as insufficient).

## AD-G4. Modules are visibility boundaries

**Context.** Current modules are namespaces.
**Decision.** `imports`/`exports` enforced by provider ownership.
**Consequences.** Real encapsulation; apps must export what they share.
**Alternatives.** Folder-only modules (rejected).

## AD-G5. Middleware is a pre-pass plus explicit after/error phases

**Context.** Onion middleware is flexible but subtle; the current contract is pre-pass.
**Decision.** Keep the pre-pass semantics, compile it, add after and error phases.
**Consequences.** Predictable ordering; post-processing is explicit.
**Alternatives.** Koa onion (rejected for this framework's ergonomics).

## AD-G6. Kysely is the only SQL compiler; Postgres is the only v1 dialect

**Context.** Kysely already underlies the data layer; the code is Postgres-shaped.
**Decision.** Keep Kysely sealed; do not build a second compiler; state Postgres-only.
**Consequences.** Honest scope; a future dialect is a new grammar, not a rewrite.
**Alternatives.** Drizzle (replace engine, reject), custom compiler (reject).

## AD-G7. Standard Schema is the only validation contract

**Context.** Valibot is sealed in http; Zod is popular.
**Decision.** Consume `~standard`; ship Valibot as the default, not the only option.
**Consequences.** No proprietary schema engine.
**Alternatives.** Own schema DSL (reject), hard-code Valibot (reject).

## AD-G8. One composite runtime scope

**Context.** Seven ALS instances exist today.
**Decision.** One `AsyncLocalStorage<RuntimeScope>` entered once; extensions derive it.
**Consequences.** Simpler and likely cheaper; requires measuring that a composite
record is not slower than separate ALS entries.
**Alternatives.** Keep seven (reject), pass everything explicitly (keep for services).

## AD-G9. Testing is not the boot seam

**Context.** `@kwivajs/testing/boot` runs production boot for the CLI.
**Decision.** Boot belongs to the kernel; testing provides the harness and fakes.
**Consequences.** The CLI depends on the kernel, testing shrinks.
**Alternatives.** Keep as is (rejected: wrong ownership).

## AD-G10. Keep 18 packages; add none for kernel/router/validation

**Context.** Package fragmentation multiplies cost.
**Decision.** Same package set; move responsibilities inside it.
**Consequences.** `core` remains large; accepted while the boundaries are real.
**Alternatives.** Split `app`, `router`, `database`, `container` (each rejected for v1
with a stated trigger to revisit).

## AD-G11. Defer workflows and product completeness

**Context.** Two durable engines and 0.x products exist.
**Decision.** v1's promise is the framework core; workflows experimental; panel and
ui-kit outside the v1 criteria.
**Consequences.** A smaller, more credible v1.
**Alternatives.** Finish everything (rejected: half-implemented features).

## AD-G12. Migration generation is a real diff

**Context.** Current generation only adds, is re-run-unsafe, and can partially roll back.
**Decision.** Diff columns/indexes/FKs/enums/search/pivots; unique names; all-or-nothing rollback.
**Consequences.** More generator complexity, far safer production schema changes.

## AD-G13. Resources are owned by the instance

**Context.** Module-global singletons exist for cache, KV, rate limit, jobs, events,
mail, storage, auth registry.
**Decision.** Every mutable runtime object belongs to an `AppInstance`; immutables
may be global.
**Consequences.** Multi-instance isolation becomes a testable guarantee.
**Alternatives.** Keep globals with resets (rejected: tests prove isolation only by discipline).

## AD-G14. Definitions are data; behavior is compiled at boot

**Context.** `defineX` factories already return records.
**Decision.** Extend the rule: no definition performs IO or registers globally;
composition consumes definitions.
**Consequences.** Inspectable apps, testable assembly, generators that match hand-written code.
