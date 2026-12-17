# ADR-UI-006 — Layout resolution

Status: Accepted (amends ADR-0013 D3/ADR-0014 D4 mechanics)

## Context

Layouts are plain components under `src/ui/layouts/`, matched by comparing mirror segments to the request pathname. This cannot match dynamic routes (`layouts/posts/$id.tsx` vs `/posts/7`), resolves the chain three times per request, and treats any `.ts` file as a layout.

## Problem

How to keep the intuitive filesystem convention while making association correct, cheap and typed?

## Constraints

Layouts stay plain components (no `defineLayout`, ADR-0013); the filesystem remains the authoring surface; the browser must resolve the same chain as the server.

## Considered options

1. Current URL-prefix matching.
2. Associate layouts to route tree nodes at codegen; resolve the chain from the match.
3. Explicit layout declarations in pages.
4. React Router-style nested route modules.

## Decision

Option 2. Codegen maps each layout file to the route nodes it covers (segment coverage over compiled patterns, longest prefix wins) and emits `layoutIds` per node. Runtime walks the matched node's `layoutIds` once per request for data, head and composition. Dynamic mirrors work. Layout modules may export `load`, `head`, `middleware`, and optional boundaries. Layout loaders run root→leaf by default (parallel opt-in).

## Rationale

Option 1 is incorrect for dynamic routes and expensive; option 3 violates ADR-0013; option 4 replaces Kwiva's model. Option 2 preserves the convention and fixes correctness with a build-time computation.

## Consequences

- One resolution per request.
- `layouts/admin/helpers.ts` fails at build time, not request time.
- Deep layouts can depend on ancestor data.
- Client and server share the same association from the manifest.

## Rejected alternatives

1, 3, 4 as above.

## Migration implications

Existing layout files keep working; a layout that previously "covered" a path by accident may stop applying (correct behavior). Helper files under `layouts/` must move.
