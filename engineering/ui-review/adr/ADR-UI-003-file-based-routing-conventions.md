# ADR-UI-003 — File-based routing conventions

Status: Accepted (reaffirms ADR-0014)

## Context

`src/ui/pages/**` maps to URLs via `derivePageRoute`: `index.tsx` names the
directory root, `$param` → `:param`, lone `$` → splat, segments verbatim.

## Problem

Which conventions should the framework support long-term: folders only, route
groups, exclusions, co-location?

## Constraints

The file path must remain the single source of the route (ADR-0014 D1); no
dotted-filename convention (TanStack style) was adopted; layout mirroring must
stay deterministic.

## Considered options

1. Current minimal convention.
2. Add route groups `(group)` for pathless layout scoping.
3. Add escape conventions (`_` prefix) for co-located non-route files.
4. Adopt dotted filenames.

## Decision

Keep option 1 as the core and add 2 and 3 as additive conventions when needed:
`(group)/` folders create layout scope without a URL segment; `_name.tsx`
files are excluded from routing. Do not adopt dotted filenames. Index, dynamic,
optional and splat semantics stay exactly as documented.

## Rationale

Groups and exclusions are the two conventions every mature filesystem router
needs and neither changes existing URLs. Dotted filenames would break ADR-0014
without benefit.

## Consequences

- Derivation lives in core discovery; the UI consumes the result.
- Non-route files can live next to pages.
- Case is preserved; case-insensitive filesystems can produce colliding
  patterns, which duplicate detection rejects.

## Rejected alternatives

Dotted filenames (ADR-0014 rejects), magic `+` files (not needed yet).

## Migration implications

None for existing pages; new conventions are opt-in.
