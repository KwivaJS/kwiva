---
title: ADR-0146 — Resilience primitives (circuit breaker and bulkhead) in @kwivajs/core
status: Accepted
date: 2026-12-16
scope: @kwivajs/core, @kwivajs/http
---

# ADR-0146 — Resilience primitives in @kwivajs/core

## Context

Every app eventually calls a dependency that fails or slows down: an HTTP API,
a database, a queue, a mail provider. Without a guard, a dying dependency holds
every caller for its full timeout, and one slow dependency drains the whole
process. The framework parity plan (PAR-027, W4-09) asks for the two standard
guards:

- **Circuit breaker** — stop calling a failing dependency, fail fast, and probe
  it again after a cool-down.
- **Bulkhead** — cap how much concurrency one dependency may consume so a slow
  provider cannot exhaust the process.

`@kwivajs/core` already owns the stores (`cache`, `kv`) and their `StoreDriver`
seam (ADR-0019), including the atomic `add` / `compareAndSet` primitives added
for cache locks (W2-07). That makes core the right home: both helpers are
engine-free, and shared breaker state can ride the same primitives without a
new dependency or a new package.

The error taxonomy (`errors.ts`) has no generic "dependency unavailable" code;
`RATE_LIMITED` is the existing retry-later signal and maps to HTTP 429.

## Decision

### D1 — Plain helper factories, not `defineX` constructs

```ts
const breaker = circuitBreaker("payments", { threshold: 5, resetMs: 30_000 });
const gate = bulkhead("payments", { limit: 10, queue: 20 });

await breaker.execute(() => chargeCard(order));
await gate.execute(() => callProvider());
```

Like `retry` / `rescue` (ADR-0023), these are runtime helpers, not app-facing
constructs: no `defineX`, no `make:` generator, no model IR change. Both are
exported from `@kwivajs/core` (`packages/core/src/resilience/`).

### D2 — Breaker state machine

States: `closed` → `open` → `half-open` → (`closed` | `open`).

- **closed**: calls run. Consecutive failures increment a counter; a success
  resets it. At `threshold` the breaker trips to `open` and records `openedAt`.
- **open**: calls fail fast with `CircuitOpenError`. Once `resetMs` has elapsed,
  the next admission reconciles the state to `half-open`.
- **half-open**: at most `halfOpenLimit` probes (default 1) run concurrently;
  extra calls fail fast. A probe success closes the breaker and clears the
  failure count; a probe failure reopens it for a fresh `resetMs`.
- A `generation` counter is bumped on every transition, so a slow probe can
  never settle a state that a later probe (or process) already replaced.

The handle exposes `state` (last known state), `execute(fn)`, `reset()`
(forces `closed`; metrics counters keep accumulating) and `stats()`
(`calls`, `succeeded`, `failed`, `rejected`, `consecutiveFailures`,
`openedAt`, `lastTransitionAt`). `onStateChange({ name, from, to, at })` is the
metrics hook and fires for every observed transition.

`threshold`, `resetMs` and `halfOpenLimit` are validated (`ValidationError`).
`clock` is a test seam defaulting to `Date.now`.

### D3 — State modes: process-local by default, cache-shared on request

Default state is a plain in-memory record per breaker instance.

`{ shared: "cache" }` persists the record through a `Cache`'s `StoreDriver`
(`cache` option; defaults to the ambient `getCache()`):

- The record is stored as one encoded string under
  `kwiva:resilience:breaker:{tenant?}:{name}` (`tenantKeyToken` segment, same
  convention as cache/KV/locks). It is independent of the cache's own prefix.
- Reads and transitions use the driver's atomic `add` (set-if-absent) and
  `compareAndSet` primitives; transitions retry CAS up to a fixed bound and
  then give up.
- **A driver without both primitives is rejected at construction** with
  `KwivaError("CAPABILITY")` naming what is missing. There is no silent
  process-local fallback and no pretend distributed breaker.
- **Shared mode is best-effort coordination, not a distributed guarantee.**
  Two processes can both observe a stale record, a CAS may lose a race, and a
  process that dies mid-probe leaves its probe counted until the record is
  reset. It narrows the failure window; it does not make breaker decisions
  linearizable.
- If a settle write fails after the guarded call already ran, the failure is
  logged through the core logger and the call's own outcome is preserved.

`stats()` and `state` in shared mode report this instance's counters and last
observed record.

### D4 — Typed errors

`CircuitOpenError` (open breaker or half-open at the probe limit) and
`BulkheadFullError` (running slots and wait queue both full) are `KwivaError`
subclasses carrying `fields` for metrics. Both use `RATE_LIMITED`: the taxonomy
has no generic unavailable code, and 429 is the established "back off and
retry" signal. A dedicated code would be an additive taxonomy change for a
later ADR.

### D5 — Bulkhead

`bulkhead(name, { limit, queue? })` is bounded concurrency plus a bounded FIFO
wait queue:

- `active < limit` → run immediately.
- otherwise, if fewer than `queue` calls are waiting → wait for a slot.
- otherwise reject with `BulkheadFullError` (`queue` defaults to 0: reject when
  full).

Slots are handed directly to the next waiter (so `active` stays accurate), and
a synchronous throw still releases the slot. `stats()` exposes `active`,
`queued`, `limit`, `queueLimit`, `completed`, `rejected`.

A bulkhead is deliberately **process-local**: it isolates this process's share
of a dependency (connection pool, worker slots). A distributed version would be
a distributed semaphore, not a counter, and is out of scope.

### D6 — Opt-in HTTP client integration

`@kwivajs/http` adds wrappers in `src/client/resilience.ts` (exported from the
client barrel; no middleware or server files change):

- `withBreaker(request, breaker)` and `withBulkhead(request, bulkhead)` return
  the same chainable `PendingRequest`; builder methods delegate and the
  terminal calls (`json`, `text`, `raw`) run inside the guard.
- `withResilience(request, { breaker?, bulkhead? })` composes both, breaker
  outermost: an open circuit fails fast without consuming a bulkhead slot.
- One terminal call is one breaker/bulkhead unit, including the request's own
  retries; per-attempt accounting would require changing the client internals.

## Rationale

- Core keeps the `@kwivajs/*` graph acyclic and engine-free: no new dependency.
- Reusing the lock atomics avoids a second shared-state mechanism and keeps the
  honesty rule from ADR-0019 (no pretend distributed primitives).
- Plain `execute(fn)` wrappers compose with `retry`/`rescue` and with each
  other, and work for any dependency, not just HTTP.
- An explicit `CAPABILITY` error at construction surfaces misconfiguration
  before traffic, not under load.

## Consequences

- `@kwivajs/core` grows a `resilience` domain; the barrel gains
  `circuitBreaker`, `bulkhead`, `CircuitOpenError`, `BulkheadFullError` and
  their types (additive).
- `@kwivajs/http` gains opt-in `withBreaker`, `withBulkhead`, `withResilience`
  wrappers (additive).
- Shared breaker state on the Keyv-backed drivers is unavailable (they expose
  no portable atomics, per ADR-0019); the memory driver and external drivers
  implementing the primitives support it.

**Related**: ADR-0009 (defineX surface), ADR-0019 (cache/KV and atomic
primitives), ADR-0023 (plain helper functions), ADR-0025 (numbering),
`docs/plans/framework-parity-adaptation.md` (PAR-027).
