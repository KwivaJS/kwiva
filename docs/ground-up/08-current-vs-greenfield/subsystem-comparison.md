# Subsystem comparison: current vs greenfield

> Narrative comparison for each major subsystem. The compact classification is in
> `retain-refactor-redesign.md`. Evidence links point into `01-current-state/`.

## 1. Package architecture

**Current.** 18 packages organized by product capability; `http` depends on `data`
and `events`; `testing` is the boot seam; 30 entry points with no tiering.
**Ideal.** 18 packages with `http → core` only, testing off the production path,
intentional subpaths, adapters as leaves.
**Differences.** Dependency direction, not package names.
**Advantages.** Lighter lightweight path, cleaner seals.
**Migration.** Move auto-REST/model-schema wiring out of http; move boot to kernel.
**Risks.** Large import churn; the barrel snapshot gate must be regenerated.

## 2. Application kernel

**Current.** `defineApp` → `loadAppDefinition` → `createKernel` → `bootApp` →
`server.start`; kernel in core; boot in testing/CLI.
**Ideal.** `defineApp` → `createApp` → `boot`/`listen`/`close`; boot owned by the
kernel; state machine; reverse disposal aggregating errors.
**Differences.** Ownership and lifecycle rigor.
**Migration.** Move `bootAppFromRoot` into core/kernel; keep the old entry as a deprecated re-export for one release.
**Risks.** Examples/CLI depend on the current seam.

## 3. Dependency handling

**Current.** Eager service bag, global name WeakMap, no scopes or overrides.
**Ideal.** Typed provider graph with singleton/request/transient lifetimes,
precomputed request plans, typed test overrides.
**Advantages.** Fixes the two-phase publication bug and enables durable testing.
**Migration.** `defineService` keeps its name; internal instantiation is replaced.
**Complexity.** Medium-high; the graph resolver is the core risk.

## 4. Modules

**Current.** Folder-scoped discovery with per-kind projections; no visibility.
**Ideal.** Imports/exports enforced by the provider graph.
**Advantages.** Real boundaries; better errors.
**Migration.** Existing modules keep working (everything effectively exported); opt-in narrowing.

## 5. HTTP engine

**Current.** Elysia owns the server and router; Kwiva mounts a full pipeline in `beforeHandle`; measured 1.9–2.8× slower than bare Bun.
**Ideal.** Kwiva owns the handler on `Bun.serve`; one pipeline; AOT-compiled routes; one context object.
**Alternatives.** (a) Keep Elysia but drive its native lifecycle only; (b) own the HTTP server and seal a router engine; (c) own everything including the router.
**Recommendation.** (c) for the router (it is small and core to performance), with Bun as the server. Keep Elysia only as a migration bridge.
**Advantages.** Removes double dispatch; makes routing precedence Kwiva's; enables the budget.
**Risks.** WebSocket upgrade, body parsing edge cases, and OpenAPI integration are currently Elysia features that must be reimplemented or re-sealed.

## 6. Routing

**Current.** Delegated to Elysia (Memoirist). Kwiva only does reverse URL generation.
**Ideal.** Owned radix tree + static map; precedence documented; 405.
**Migration.** Route definitions stay; mounting changes.
**Performance.** Static O(1), dynamic O(segments).

## 7. Middleware

**Current.** Flat pre-pass inside the pipeline; one `next` closure per middleware; no global or error middleware.
**Ideal.** Same pre-pass semantics, compiled chain, one `next` per request, named scopes, error phase.
**Advantage.** Keeps the predictable model while removing cost.

## 8. Context

**Current.** Spread of core context + ~17 closures + Set + unused Response.
**Ideal.** One object, prototype methods, lazy getters, typed extensions.
**Types.** `RequestContextWith` stays; extension declarations become typed.

## 9. Validation

**Current.** Standard Schema sections split at mount; Valibot sealed; output validation always on in the pipeline.
**Ideal.** Same seam, output validation off in production, no clones, JSON Schema at boot.
**Decision.** Retain the architecture; tighten the runtime.

## 10. Errors

**Current.** Central map, `KwivaError`, normalized, headers reapplied.
**Ideal.** Same contract plus dev/prod split, aggregated boot errors, one `onError` phase.
**Decision.** Retain with refinements.

## 11. Lifecycle and resources

**Current.** Kernel disposers; server shutdown drains waitUntil; no unified owner; first failing disposer aborts the rest.
**Ideal.** State machine, resource stack, reverse disposal with aggregation, timeouts, leak counters.
**Decision.** Redesign.

## 12. ORM/model

**Current.** Typed DSL → IR, Kysely queries, instances, relations, migrations, FTS, REST. Gaps: incomplete relations, additive-only generation, REST parser bugs, dead audit/hook surface.
**Ideal.** Same foundation, complete relation contract, real diff migrations, corrected REST (or deferred), no dead surface.
**Decision.** Refactor the foundation; redesign relations/migrations/REST.

## 13. Query engine

**Current.** Immutable state + one Postgres grammar over Kysely + processors. Missing groupBy/having/union/locking/raw.
**Ideal.** Same, completed, with keyset iteration and no extra counts.
**Decision.** Retain + complete.

## 14. Relations

**Current.** Nine kinds, batched loading, silent gaps (no constraints, morph nesting, pivot writes, inconsistent scopes).
**Ideal.** Every declared kind complete or absent; consistent scopes; pivot API.
**Decision.** Redesign the contract, reuse the loaders.

## 15. Migrations

**Current.** Ledger, batches, capability gating, searchable; generation is additive-only and re-run-unsafe; partial rollback risk.
**Ideal.** Real diff, safe names, all-or-nothing rollback, post-commit ops.
**Decision.** Refactor runner + redesign generation.

## 16. Auth / authorization

**Current.** Better Auth sealed but types leak; policy registry global; precedence implemented three times.
**Ideal.** One precedence function, cookie policy, no engine types, no global registry.
**Decision.** Retain engine, refactor architecture.

## 17. Events / jobs / workflows

**Current.** Three background systems with duplicated retries; sync queue contract; process globals; no leases.
**Ideal.** One work runtime; events enqueue jobs; async queue contract; leases; instance scoping; workflows deferred.
**Decision.** Redesign.

## 18. Mail / storage / cache

**Current.** Mail queue placeholders; storage guards inconsistent; cache/KV process-global with JSON encoding.
**Ideal.** Mail via jobs; guards everywhere; instance-scoped cache with a complete driver contract.
**Decision.** Refactor each.

## 19. Client / UI / UI-kit / Panel

**Current.** Strong client engine seal; two SSR pipelines; UI-kit 0.0.1 with 2 tests; panel memory persistence and boot-time writes.
**Ideal.** One SSR pipeline, tested UI-kit, panel without source writes or dead models.
**Decision.** Refactor client; redesign UI pipeline; defer panel product completeness.

## 20. Testing / CLI

**Current.** Testing is the boot seam; CLI is broad with stubs.
**Ideal.** Testing is a harness; CLI is tooling with every command real.
**Decision.** Moves + stubs removed or implemented.

## 21. Performance

**Current (Measured).** 1.9–2.8× slower than Bun; startup 10–20×.
**Ideal.** ≤1.15–1.6×; startup ≤250 ms minimal.
**Decision.** Structural fix first (HTTP), then local allocation fixes.
