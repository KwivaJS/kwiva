# ADR-UI-020 — Type generation and route inference

Status: Accepted

## Context

`routes.gen.ts` augments `RegisteredPages` with params per pattern, which types
`Link to`/`params`. Search and loader output types do not flow; `usePage` is
`Record<string, unknown>`; `Page` generics are erased at discovery.

## Problem

How should types flow from filesystem routes to components, links and hooks?

## Constraints

Generated files are deterministic and gitignored; declaration merging is the
extension seam; strict TypeScript with `noUncheckedIndexedAccess`; no runtime
type information.

## Considered options

1. Params only (current).
2. Full register: params, search, load result, per pattern; one augmentation.
3. Generated route-specific `Page` types imported by app code.

## Decision

Option 2. `RegisteredPages` entries become
`{ params; search?: unknown; load?: unknown }`. Codegen reads the phantom type
field on the page definition to emit `search` (the `validateSearch` output) and
`load` (the `load` return). `Link`/`useNavigate` type `search` from the entry;
`useSearch` and `usePage` return it by `to`/pattern. Option 3 is rejected because it forces app code to import generated modules (ADR-0017 D5).

## Rationale

Declaration merging is already proven for params and requires no app imports; extending the entry is additive and keeps one register.

## Consequences

- End-to-end inference for links, search and page props.
- The register grows with the app; type-check cost is bounded by one interface.

## Rejected alternatives

1 (incomplete), 3 (violates generated-import rule).

## Migration implications

Existing entries gain optional fields; apps that hand-augmented `RegisteredPages` keep working (params required, others optional).
