# ADR-UI-001 — Router ownership and React renderer boundary

Status: Accepted (reaffirms ADR-0009/ADR-0014/ADR-0017)

## Context

`@kwivajs/ui` owns file-based routing, matching, navigation and SSR. React is a
peer dependency used only inside this package (`react-dom/server` in
`render/stream.ts`, `react-dom/client` in `navigation/hydration.ts` and
`islands/hydrate.ts`). App code imports `@kwivajs/*` only.

## Problem

Which parts of routing, rendering, hydration and navigation does Kwiva own, and
which does React own? A wrong boundary either reimplements React internals or
lets a third-party router leak into app code.

## Constraints

Engine seal (ADR-0009), acyclic package graph, browser-safe root barrel,
`defineX` surface covenant, Bun-native runtime.

## Considered options

1. Adopt React Router / TanStack Router as the router.
2. Own the router and delegate rendering/reconciliation/hydration to React.
3. Own the router and also own a custom renderer/reconciler.

## Decision

Option 2. Kwiva owns: route derivation, the route tree, matching, page
execution, envelope/seed transport, navigation state, history, cache, head
metadata, and the document shell. React owns: element model, rendering (Fizz),
hydration, reconciliation, Suspense and error boundaries. The framework exposes
`definePage`, `Link`, hooks and boundary components; it does not expose React
internals or a second router.

## Rationale

Option 1 leaks another framework's model into app code and duplicates Kwiva's
matcher. Option 3 is explicitly forbidden by the audit rules and would be
unmaintainable. Option 2 matches the existing, tested implementation and keeps
React replaceable behind the surface.

## Consequences

- React stays peer-only and sealed; app code never imports it for routing.
- Hydration must use standard React APIs (`hydrateRoot`), not custom ones.
- The router's correctness is Kwiva's responsibility (see ADR-UI-002/013).

## Rejected alternatives

React Router/TanStack Router (ownership leak), custom reconciler (scope and
risk).

## Migration implications

None; this ADR records the existing contract. Future engine changes stay behind
the package boundary.
