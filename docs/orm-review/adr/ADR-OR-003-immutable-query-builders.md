# ADR-OR-003 — Immutable query builders

## Context

`QueryBuilder` mutates one `QueryState`. Terminals mutate it further
(`first()` sets `limit(1)`), and `select()` returns a builder that shares the
original's arrays. The audit found this is the root of several reuse and
concurrency hazards.

## Problem

Should the fluent builder be mutable (Eloquent-style) or immutable
(Kysely-style)?

## Requirements

- Safe reuse of a base query.
- Safe concurrent use.
- Cheap chaining.
- Typed narrowing on `select`.
- No surprising state leaks.

## Alternatives

1. **Mutable (current).** Minimal allocation, matches Eloquent, unsafe.
2. **Immutable builder.** Every method returns a new builder with a new state.
3. **Mutable with clone-on-terminal.** Eloquent's approach: terminals clone.

## Decision

Adopt alternative 2: immutable builders. `QueryState` is frozen; each clause
returns a new builder sharing unchanged sub-arrays (structural sharing).
Terminals never mutate.

## Rationale

- Eliminates the `first()`/`value()` limit leak and `select()` shared-array bug.
- Makes concurrent queries safe by construction.
- Matches Kysely's proven model and enables safe caching later.
- Cost is one small object per chain step, negligible against I/O and hydration.

## Trade-offs

- More allocations per chain.
- Scope helpers and `withScopes` must return builders rather than mutate.
- Internal code that relies on mutation must be updated.

## Consequences

- `chunk` cloning becomes trivial.
- `select()` no longer shares arrays.
- `where(group)` builds a new state rather than pushing into the parent.

## Migration implications

Public API is source-compatible for normal chaining (`Post.where(...).get()`).
Code that retains a builder and expects later mutations to affect it must
change; document in the migration guide.
