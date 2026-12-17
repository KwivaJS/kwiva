# 05 — Layout Resolution and Composition

## 1. Current model (verified)

Layouts are plain components in `src/ui/layouts/` (`pages/layout-resolution.ts`):

- `root.tsx` → mirror `[]` → wraps every page.
- `admin.tsx` → mirror `["admin"]` → wraps `/admin/**`.
- `admin/users.tsx` and `admin/users/index.tsx` both → `["admin","users"]`.
- Matching compares mirror segments against the **request pathname**
  segments (`resolveLayouts:113-132`), not against the matched route pattern.
- Deepest match wraps first; ancestors compose outward (`compose.ts:72`).
- Injected props: `children`, `session`, `url`, `params`, optional
  `queryClient`, `queryState`, `data`.
- A layout module may export `load(ctx)`; matched loaders run in parallel
  after page search validation and before the page loader
  (`render/layout-data.ts`).
- A layout module may export a static `head` object; it is merged under the
  page head for matched layouts (`render/head-merge.ts`).

## 2. Evaluation of each concern

1. **Root layout behavior** — always in scope only if the file exists; the
   `[]` mirror includes everything. Verified.
2. **Nested layout discovery** — filesystem walk at boot
   (`discoverLayouts`) and a second walk in codegen (`scanLayoutFiles`).
3. **Path matching** — literal prefix only. A layout mirroring a dynamic route
   (`layouts/posts/$id.tsx`) can never match `/posts/7` because `"$id"` is
   compared to `"7"`. [V]
4. **Deepest-layout resolution** — sort by segment count; ties are unstable
   (`Array.prototype.sort` stable in V8/JSC, order from filesystem walk).
5. **Parent-child composition** — correct ordering in `composeTree`.
6. **Layout ordering** — shallowest first for head; reversed for wrapping.
7. **Layout-specific loading** — `load` export, parallel, no ordering.
8. **Layout-specific metadata** — static `head` only; cannot derive from data
   or params.
9. **Layout-specific middleware** — none.
10. **Layout-level error boundaries** — none; the page boundary sits inside all
    layouts (`composeTree` wraps content with the ErrorBoundary before layouts).
11. **Layout-level pending boundaries** — none.
12. **Layout data dependencies** — layout loaders run in parallel and cannot
    read `layoutData` of ancestors; only the page sees the merged map.
13. **Layout context propagation** — the same `session`/`url`/`params` to all;
    no layout-specific context.
14. **Layout remounting** — layouts are re-rendered on every state change; no
    identity keying, so a navigation between two pages under the same layout
    preserves React state only if the element type/position is stable
    (it is, because composeTree renders the same layout component around new
    children). Cross-layout navigation changes the element type → remount.
15. **Navigation behavior** — client resolves the same layout chain from the
    bundled manifest (`renderPageState`), so server/client agree.
16. **Server rendering** — `resolveLayouts` runs three times per request
    (layout data, head merge, compose). [V]
17. **Streaming** — layouts participate in the shell; a layout that suspends
    without a Suspense boundary blocks the shell.
18. **Hydration** — layouts hydrate as part of the single root; the island
    model would create separate roots inside them.

## 3. Weaknesses

- **URL-prefix association instead of route hierarchy.** Layouts cannot mirror
  dynamic segments; a pathless layout group is impossible; a layout file for a
  route that doesn't exist still applies to any URL with that prefix.
- **Three resolutions per request**, each re-resolving components for every
  matched layout (measured 91 µs per resolve with 201 layouts).
- **Any `.ts` file under `layouts/` is treated as a layout**; a helper module
  crashes every request under its prefix (`layoutComponent` throws).
- **Layout loaders are isolated and unordered**; a root layout cannot depend on
  a tenant resolved by a deeper layout.
- **Layout head is static**, no params/data.
- **No layout guards**, so authorization must be repeated per page or in global
  middleware.
- **Layout data is untyped** (`Record<string, unknown>`).
- **Two filesystem walkers** implement discovery (Bun.Glob in CLI, bunWalkFiles
  in UI), with slightly different exclusion rules.

## 4. Is path-scoped layout sufficient?

For a filesystem-first framework it is intuitive and sufficient for flat
applications, but it does not compose with dynamic routes, pathless groups,
guards or typed data. The recommendation is not to copy React Router's route
nesting; it is to keep the filesystem convention while binding layouts to the
**route tree** at codegen time:

- Codegen associates each layout file with the route node(s) it covers
  (prefix coverage over compiled segments, not raw URL).
- The manifest carries `layouts: string[]` per route (root → deepest).
- Runtime resolves the chain from the matched route (O(depth)), once per
  request, and reuses it for data, head and composition.
- Layout files are validated as components at build time; helpers must live
  outside `layouts/` (or be excluded by a filename convention).
- Layout loaders run in chain order (root → leaf) so deeper layouts can read
  ancestor data; or explicitly document parallel isolation.
- Layout-level `head` may be a function of `{ params, data }`.

This keeps the developer-facing convention (`admin/users.tsx` wraps
`/admin/users/**`) while making it correct for `/posts/$id` and cheap at
runtime.

## 5. Decisions

| Question                               | Decision                                                      |
| -------------------------------------- | ------------------------------------------------------------- |
| Build-time or runtime resolution?      | Association at build time; composition at runtime             |
| Route-tree association instead of URL? | Yes                                                           |
| Layouts as factories?                  | No; keep plain components                                     |
| Layout middleware?                     | Add a `middleware` export resolved in the route pipeline      |
| Layout error/pending boundaries?       | Optional exports, composed per layout                         |
| Parallel or sequential layout loaders? | Sequential root→leaf by default, with `parallel: true` opt-in |
