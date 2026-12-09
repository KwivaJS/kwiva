---
title: ADR-0135 — CLI command bus and lifecycle events
status: Accepted
date: 2026-12-01
scope: @kwiva/core, @kwiva/cli, @kwiva/events
---

# ADR-0135 — CLI command bus and lifecycle events

## Context

Artisan can be driven in three ways: from the shell (`php artisan mail:send`),
from another command (`$this->call()` / `callSilently()`), and from application
code (`Artisan::call()` with buffered output, `Artisan::queue()` for background
execution). It also emits `ArtisanStarting`, `CommandStarting`, and
`CommandFinished` events so applications can observe and instrument commands.

Kwiva has none of these: `defineCommand` handlers get a bare options bag, and
there is no way to call a command programmatically or observe a run. `@kwiva/events`
already provides an in-process bus with `defineEvent`, `emit`, `listen`, and
`eventList` (ADR-0132); `@kwiva/jobs` provides `dispatch` and a worker.

## Decision

### D1 — Programmatic call with buffered output

`@kwiva/cli` exports `callCommand(name, params, options?)`. It resolves through
the same registry as the binary, captures output in a buffer, and returns the
exit code. `{ buffer: false }` forwards to the live output stream. The command
handler also receives `ctx.call` / `ctx.callSilently` for nested invocation.

### D2 — Lifecycle events through the installed event bus

Three events are declared in `@kwiva/cli` with `defineEvent` and published via
`@kwiva/events`: `CommandStarting { name, args, options }`,
`CommandFinished { name, exitCode, durationMs }`, and `ArtisanStarting { argv }`
(named for Artisan parity). Apps subscribe with `listen("cli.command.starting",
handler)`. No globals are added (ADR-0023 D1); events are explicit imports.

Emission is best-effort: a failing subscriber is reported through the CLI IO
layer and never changes the command's exit code.

### D3 — Queued commands are a seam, not a new engine

`queueCommand(name, params)` wraps a command invocation as an ad-hoc
`@kwiva/jobs` job through the existing dispatch seam. It ships only if the
driver-neutral dispatch path can carry it without importing `jobs-pg-boss`
into `@kwiva/cli`; otherwise it remains deferred and documented. **R4
outcome:** the jobs `dispatch` seam is driver-neutral, but re-invoking a CLI
command inside a queued job requires process/root rehydration outside the
driver-neutral payload; `queueCommand` is deferred to a later track. No
`@kwiva/jobs-pg-boss` import is added to `@kwiva/cli`.

### D4 — Graph invariant preserved

Nothing in `@kwiva/*` may depend on `@kwiva/cli` (ADR-0009). The programmatic
API is consumed by apps and by the binary only. `@kwiva/cli` uses `@kwiva/events`
and `@kwiva/jobs` as already-declared dependencies; no new `@kwiva/*` edge is
created.

## Consequences

- Command execution is observable and testable: tests subscribe to lifecycle
  events and assert on `callCommand` exit codes and buffers.
- Nested calls inherit `--quiet`/`--json`/`--no-ansi` context.
- No new runtime dependency; the `@kwiva/events` and `@kwiva/jobs` deps
  become genuinely used rather than speculative.

**Related**: ADR-0009, ADR-0132, ADR-0133.
