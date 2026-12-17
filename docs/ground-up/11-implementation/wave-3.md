# Wave 3 specification

> Cache/KV isolation · storage hardening · auth consolidation · events runtime.
> Owners: C3 → `packages/core/src/{store,cache,kv}` (+tests), S3 → `packages/storage/src/**`,
> A3 → `packages/auth/src/**`, E3 → `packages/events/src/**`.
> Same hard rules and ownership protocol as Wave 1. Gate: full `bun run ci`.

## Agent C3 — cache/KV instance scoping

Goal: remove process-wide cache/KV singletons and make the store contract complete.

1. `StoreDriver` gains optional `getMany`, `setMany`, `increment`, `disconnect`.
2. The memory driver stores values directly (no JSON round-trip); external drivers
   keep the versioned codec.
3. `Cache` and `Kv` become instance constructors (`createCache({ driver, prefix, tenant })`,
   `createKv(...)`). Keep `getCache`/`getKv` as deprecated accessors over an explicit
   ambient instance for compatibility, or update all call sites if feasible within the package.
4. Tag index writes are atomic where the driver supports it; stale ids pruned.
5. Tests: two instances isolated with the same key; TTL with a fake clock; driver
   contract suite for memory; batch/increment; tag invalidation.

Ownership: only `packages/core/src/store`, `packages/core/src/cache`,
`packages/core/src/kv` and their tests. Do not touch the kernel/provider code.

## Agent S3 — storage hardening

1. Enforce `assertSafeKey` + `assertWithinScope` on **input and returned keys** for
   every operation (get/head/list/delete/copy/move/put/url), not only `clear()`.
2. Create adapters lazily on first use; dispose them on close.
3. Recording is off by default (opt in for tests).
4. Remove the module-level storage singleton in favor of an instance (keep a deprecated
   accessor if other packages rely on it; report cross-package needs).
5. Tests: traversal rejection, tenant isolation, returned-key guard, lazy creation,
   fake/recording behavior.

## Agent A3 — auth consolidation

1. One precedence function (`before hook → policy rule → ability map → deny`) used by
   `requireAuth`, policy dispatch and the HTTP permission checker.
2. Remove engine-derived types (`BetterAuthInstance`, `BetterAuthOptions`) from the
   public barrel or move them behind an internal subpath; public types are Kwiva-owned.
3. Apply `auth.authorization.policies` from config (currently silently ignored) or remove the option.
4. Replace the process-global policy registry with an app-scoped one (keep a deprecated default for tests if needed).
5. Tests: policy matrix, HTTP/MCP/panel parity for one check, config policies applied,
   no engine types in the emitted public declarations.

## Agent E3 — events runtime

1. Make the event bus instance-scoped (`createEventBus` owned by the app); keep a
   deprecated default for compatibility.
2. Queued listeners dispatch through the jobs queue driver when installed; otherwise
   run in-process with a documented warning (no private retry loop duplicating jobs).
3. Use `@kwivajs/core`'s `retryDelay` instead of a local backoff implementation.
4. Install an `afterCommit` transaction hook (expose an installer; the data runtime
   wires it in a later wave) and test the immediate fallback.
5. Tests: instance isolation, queued listener uses the driver, retry policy, afterCommit behavior, fakes.

## Integrator

Archive-diff ownership audit, cross-package edits (package.json/barrels/boot wiring),
full CI, benchmark, `wave-3-report.md`.
