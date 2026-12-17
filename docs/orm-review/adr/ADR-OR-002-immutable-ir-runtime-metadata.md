# ADR-OR-002 — Immutable compiled IR, separate runtime metadata

## Context

`defineModel` compiles a `ModelDefinition` IR, but the IR is a plain mutable
object: `Model.index()`, `Model.unique()`, `Model.hook()` and `observe()` push
into it after definition. The model registry is a module-level `Map`. This makes
metadata shared mutable state across the process.

## Problem

How should model metadata be represented, owned and mutated?

## Requirements

- Cross-package IR contract (`@kwivajs/core`).
- Additive-only evolution.
- Per-app isolation for tests and multi-app processes.
- Cheap access at query and hydration time.
- Hooks/scopes/casts configurable at runtime.

## Alternatives

1. **One mutable IR (current).** Simple, fast, unsafe.
2. **Frozen IR + mutable runtime object.** IR is a pure compiled contract;
   runtime metadata (hooks, scopes, casts, accessors, mutators, global scopes,
   fillable, tenant field) lives beside it.
3. **Everything in a registry object keyed by name.** Uniform but loses the
   per-model typed surface.

## Decision

Adopt alternative 2:

- `ModelDefinition` is compiled once and deep-frozen.
- `ModelRuntime` holds mutable per-app metadata.
- A `ModelRegistry` owned by the app holds name → runtime.
- Derived lookup tables (field→column, column→field, kinds, data keys) are
  cached on the runtime at definition.

## Rationale

- Mutation via statics (`Model.index`) is a convenience that can be replaced by
  options (`indexes`) or runtime registration without touching the IR.
- Freezing prevents accidental cross-model corruption and makes the
  "frozen contract" documentation true.
- App-owned registry removes process-global state.

## Trade-offs

- `Model.index()` after definition either throws or must mutate a runtime copy
  used by migrations. Recommended: keep `index()` only before registration, or
  return a new model value.
- Slightly more objects per model.

## Consequences

- `Object.freeze` recursively in `compileIR`.
- Remove `definition.indexes.push` and `definition.hooks.push` from statics.
- `resetRegistry` operates on an app registry, not globals.

## Migration implications

Public chaining `Post.index([...])` used after definition must be reviewed;
options-based indexes remain. Internal only otherwise.
