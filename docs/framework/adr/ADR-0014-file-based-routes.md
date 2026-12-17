---
title: ADR-0014 — File-based routes
status: Accepted
date: 2026-10-02
scope: @kwivajs/core, @kwivajs/ui, @kwivajs/cli
---

# ADR-0014 — File-based routes

## Context

ADR-0013 removed declared wiring: `defineApp` discovers pages from
`src/ui/pages`, layouts resolve by folder convention, and registration arrays
are additive only. One restatement survived: the page's **route** is still
passed to the factory as a string —

```ts
// src/ui/pages/posts/index.tsx
export const postsIndexPage = definePage("/posts", { load, render });
```

The URL duplicates what the file already encodes (`posts/index.tsx` → `/posts`).
Layouts already mirror the declared path (`layouts/admin.tsx` wraps
`/admin/**`), so a page whose declared path disagrees with its file location
makes layout resolution silently wrong. The file system is the last place the
framework documents layout and page identity; deriving the route from the file
removes the final string that can drift.

## Decision

### D1 — The file path is the route

For pages discovered under `src/ui/pages/`, the URL derives from the file
path, relative to that folder. Directory and file segments become URL
segments **verbatim** (case preserved; a `kebab-case` file name is a
`kebab-case` segment — no case mangling).

| File                    | Route         |
| ----------------------- | ------------- |
| `pages/index.tsx`       | `/`           |
| `pages/posts/index.tsx` | `/posts`      |
| `pages/posts/show.tsx`  | `/posts/show` |
| `pages/posts/$id.tsx`   | `/posts/:id`  |
| `pages/files/$.tsx`     | `/files/*`    |
| `pages/admin/$.tsx`     | `/admin/*`    |

- `index.tsx` names the directory root.
- A `$param` segment maps to a `:param` path parameter.
- A lone `$` segment maps to a catch-all splat (`*`).
- Nested `$` folder segments compose: `pages/posts/$id/comments.tsx` →
  `/posts/:id/comments`.

Kwiva uses **folders**, not dotted filenames, for parameters and splats —
TanStack Router's `posts.$id.tsx` / `routeTree.gen.ts` are explicitly not
adopted.

### D2 — Two forms; explicit path wins

- Discovered (in-tree) pages declare no path:
  `definePage({ load, render })` — the route is derived from the file.
- Additive (out-of-tree) pages keep the explicit form:
  `definePage(path, { load, render })` — registered via `defineApp`'s
  additive `pages` array (ADR-0013).
- If a discovered page also passes a path, the **explicit path wins** (it is
  the override).
- Two pages deriving the same pattern → discovery error (a duplicate route is
  a bug, not a fallback).

### D3 — Derivation and codegen ownership

- **Derivation** (file → pattern) is part of `@kwivajs/core`'s discovery: the
  `defineApp` scan of `src/ui/pages` derives each page's route pattern as it
  registers the module.
- **Type codegen** is owned by `@kwivajs/cli`: `kwiva dev` and `kwiva build`
  emit a route tree (patterns, page imports, lazy module refs) plus the
  derived route types into `src/.kwiva/types/route-tree.gen.ts`. The file is
  generated, gitignored, and cleaned by `scripts/clean.ts` (any `.kwiva/`).
- **Consumption** is owned by `@kwivajs/ui`: the renderer matches the derived
  registry and resolves layouts over it.

`@kwivajs/cli` already depends on `@kwivajs/core` and nothing depends on
`@kwivajs/ui` or `@kwivajs/cli` (ADR-0009), so this split adds no graph edges.

### D4 — Layout mirroring mirrors derived paths

Layout resolution (ADR-0013 D3) is unchanged mechanically: `root.tsx` wraps
every page; a path-mirrored file scopes its subtree. The only change is the
source of the path — it now mirrors **derived** routes, so file and layout can
never disagree.

## Rationale

- ADR-0013's principle — the framework derives what the folder already
  documents — had one remaining exception (the `path` string). This closes it.
- The file tree is teachable: the URL of a page is visible in the file browser
  without opening the file.
- Layout mirroring becomes deterministic, which removes a whole class of
  layout-resolution bugs.
- Generated route types keep the "pages are typed by their path params"
  promise (`12-ui.md`) when the route is no longer a literal in the file.

## Consequences

- ADR-0013 is amended: the `definePage(path, { load, render })` signature in
  D3 becomes the two-form rule above.
- `kwiva make:page posts/show` scaffolds `src/ui/pages/posts/show.tsx`; the
  route is implied by the generated path.
- `route-tree.gen.ts` is Kwiva's first generated-types artifact. It is
  regenerated on dev/build when pages are added, renamed, or removed; HMR
  reflects the change without a restart.
- **Deferred** (unchanged behavior): page-vs-RPC URL coexistence
  (`11-server.md`'s "disambiguate pages and RPC in routing") is a separate
  concern and is not decided here.
- **Deferred** (unchanged gap): there is no typed `Link`/`useNavigate` API in
  the docset; the generated route tree is the foundation a future navigation
  API would type against.
- `docs/research/04-tanstack-router.md` remains verbatim reference; its
  "→ Kwiva" mapping notes are superseded by this ADR in place.

## Amendment (V1 router refactor)

D1–D4 remain. File derivation is unchanged; the **generated route tree becomes
the single runtime source of truth**. `@kwivajs/cli` emits `routes.gen.ts` with
ranked descriptors (`src/.kwiva/routes.gen.ts`), and `@kwivajs/ui` exposes one
`matchRoute` implementation used by both server and browser. Static segments
outrank dynamic segments, which outrank splats; `/posts/new` no longer loses to
`/posts/:id`. The runtime `matchPath` scan remains only as a deprecated adapter.
`PageTree` from `route-tree.gen.ts` now feeds typed `to`/`params` through
`RegisteredPages`, so codegen types are finally load-bearing.
