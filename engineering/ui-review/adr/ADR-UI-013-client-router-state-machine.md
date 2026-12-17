# ADR-UI-013 — Client router state machine

Status: Accepted

## Context

Navigation state is a `PageState` object plus an event emitter (`start`,
`finish`, `error`, `abort`, `blocked`, `restore`, `cache-hit`, `prefetch`).
`useNavigation` derives status from events; `isNavigating` stays true after
`finish`. Pending UI is a timer closure. There is no transition validation.

## Problem

Should the router own an explicit state machine, or stay event-driven?

## Constraints

Must remain framework-free (no engine), testable without a DOM, and
compatible with the existing `Router` API (`visit`, `reload`, `back`, `on`,
`abort`, `block`).

## Considered options

1. Keep event-driven state.
2. Explicit reducer with states and validated transitions; events derived.
3. Adopt XState or another engine.

## Decision

Option 2. States: `idle | matching | blocked | loading | pending | redirecting |
committing | committed | failed | cancelled | restoring`. A pure reducer
computes the next state from an action (`VISIT`, `BLOCKED`, `FETCHED`,
`REDIRECT`, `MODULES_READY`, `COMMIT`, `FAIL`, `ABORT`, `POP`, `RESTORED`,
`CACHE_HIT`). Hooks read the state; the emitter is fed from transitions.
Option 3 is rejected by the engine-seal/zero-dependency stance.

## Rationale

The current bugs (stuck `isNavigating`, pending timer closure, blocker bypass on popstate) are consequences of unowned state. A reducer fixes them structurally and is trivially unit-testable.

## Consequences

- `useNavigation` is correct by construction.
- Every transition is observable and testable.
- The existing event names remain as derived signals.

## Rejected alternatives

1 (bug-prone), 3 (new engine).

## Migration implications

`Router` API unchanged; `RouterEvent` payloads unchanged; `NavigationStatus`
gains values (additive).
