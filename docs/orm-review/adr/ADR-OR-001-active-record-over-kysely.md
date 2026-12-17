# ADR-OR-001 — Keep Active Record over Kysely

## Context

Kwiva's ORM is an Eloquent-shaped Active Record layer: model consts carry both
query statics and instance behavior, and Kysely compiles SQL. The audit found
localized defects (mutable builder state, incomplete Bun SQL driver) but no
evidence that the paradigm itself is wrong.

## Problem

Should Kwiva keep Active Record, adopt a Data Mapper/Unit of Work, or expose
Kysely directly?

## Requirements

- Intuitive model API for app developers.
- Accurate TypeScript inference.
- Minimal runtime overhead.
- Full SQL access when needed.
- Bun-native execution.

## Alternatives

1. **Expose Kysely directly.** Maximum control, poor ergonomics for models,
   relations, hydration.
2. **Data Mapper + Unit of Work (MikroORM-style).** Strong change tracking, high
   complexity, identity map, persistence context, flush semantics.
3. **Active Record over Kysely (current).** Model-oriented DX, Kysely SQL.

## Decision

Keep Active Record over Kysely for v1. Do not add a Unit of Work.

## Rationale

- The model promise (relations, hydration, naming, tenancy, hooks) is the
  framework's value; Kysely provides the compiler.
- Active Record matches Eloquent mental models and the existing docs.
- Unit of Work costs are not justified by a demonstrated need; the dirty
  snapshot already covers single-entity persistence.
- Kysely remains available internally for advanced SQL, not as the app API.

## Trade-offs

- No cross-aggregate change tracking; callers manage transaction boundaries.
- No identity map; the same row can be two instances.
- Active Record couples data and behavior, which complicates some testing.

## Consequences

- Fix builder immutability and driver completeness rather than redesign.
- Revisit only if a feature (e.g., cross-aggregate consistency) demands it.

## Migration implications

None: the paradigm is unchanged. The public API stays, with documented fixes.
