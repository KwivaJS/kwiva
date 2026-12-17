# ADR-UI-002 — Route manifest and route compilation

Status: Accepted

## Context

Today the page set is enumerated by `writeRouteTree` (`route-tree.gen.ts`),
`writeRoutes` (`routes.gen.ts`) and `discoverPageFiles` (entry comments), plus
runtime derivation in core discovery (`derivePageRoute`). The server builds
its tree from the runtime registry while the browser imports `routes.gen.ts`.

## Problem

Multiple enumerations can drift, and a page present on one side but not the
other fails at runtime. Matching is also a linear scan (measured 11/46/355 µs at
100/1,000/5,000 routes).

## Constraints

Deterministic generated output, no new engine, additive-only generated changes
within a major, `@kwivajs/cli` owns codegen (ADR-0014 D3).

## Considered options

1. Keep the current multi-emitter arrangement.
2. One CLI collection pass emitting a single manifest consumed by server,
   browser, and types, with runtime matching over the compiled tree.
3. Generate nothing; derive everything at runtime.

## Decision

Option 2. The manifest carries: sorted descriptors (id, kind, path, mode,
source, parentId), the built tree, lazy page/layout module maps, layout
association per node, and the `RegisteredPages` augmentation (params, search,
load). `route-tree.gen.ts` keeps only RPC route contracts until they move.
Matching keeps the current ranked algorithm as the oracle and adds a compiled
segment index for the hot path. `buildTree` rejects ambiguous compiled shapes
(`/posts/:id` vs `/posts/:slug`).

## Rationale

One source removes drift; the oracle keeps behavior stable while the index
improves scale; determinism keeps builds reproducible.

## Consequences

- The entry imports the manifest; no filesystem scan at bundling time.
- Ambiguity becomes a build error instead of silent precedence.
- Generated file churn in one artifact instead of three.

## Rejected alternatives

Option 1 (drift), option 3 (nondeterministic, slow, untyped).

## Migration implications

Old page exports in `route-tree.gen.ts` remain for one major; consumers of
`routes.gen.ts` see additive fields only.
