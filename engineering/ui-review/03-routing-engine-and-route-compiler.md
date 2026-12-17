# 03 — Routing Engine and Route Compiler

## 1. Route model (verified)

`packages/ui/src/routing/types.ts` defines the runtime route model:

```ts
RouteNode {
  id, kind: "layout" | "page" | "notFound", path, segments, rank,
  params, mode: "exact" | "prefix", parentId, children, source
}
RouteTree { nodes, pageIds }
RouteMatchResult { matches (root→leaf), params, pattern, rank }
```

Supported today:

- Static routes, dynamic `:param`, optional `:param?`, splat `*`.
- Nested routes through segments and layout `prefix` nodes.
- Index routes (`index.tsx` collapses to the directory root).
- Route metadata: `id`, `source`, `path`, `kind`, `mode`, `rank`.
- Route hierarchy: `parentId`/`children` computed by `buildTree`.
- Layout association: `nearestLayout` by segment coverage.
- Boundaries and loading live on the page definition, not the route node.

Not supported: route groups (pathless layouts), per-route metadata beyond the
node, route-level code splitting at the route-model level (handled by the
module maps), search-param schema on the tree, route-level middleware (only
page-level), named routes, base paths.

## 2. Matching algorithm (verified, `routing/match.ts`)

- `compileRoute` splits on `/`, filters empties, decodes nothing; `:x?` →
  optional; `*` → splat; rank static 3 > dynamic 2 > optional 1 > splat 0.
- `matchRoute` decodes the pathname segment by segment with
  `decodeURIComponent` (malformed → `null`), linearly scans all page nodes
  (first match wins because pages are rank-sorted), then builds the layout
  chain from the winning page's ancestors (fallback: prefix scan).
- `compareRank` compares rank vectors lexicographically then by length.
- `isConflict` flags only identical `path` + `mode` + `kind`.

Weaknesses:

1. **Linear scan.** Measured 11 µs / 46 µs / 355 µs per match at 100 / 1,000 /
   5,000 routes (Bun 1.4.0, this machine). No trie or segment index.
2. **Ambiguity is silent.** `/posts/:id` vs `/posts/:slug` (or `/a/:x?` vs `/a`)
   both match; ordering decides, with no diagnostic. `isConflict` cannot see
   shape collisions.
3. **Normalization is minimal.** Trailing slashes are collapsed by
   `filter(Boolean)`; no case normalization, no `.`/`..` handling, no base path
   or mount prefix. `%2F` inside a segment decodes to a value containing `/`,
   which can confuse consumers that re-split params.
4. **Repeated work.** `layoutChain` builds a `Map` of every node per match.
5. **Layout chain uses two mechanisms** (tree ancestors or prefix fallback)
   depending on `parentId`, which means the semantics depend on generation
   details.

Correct behaviors worth keeping: static beats dynamic beats splat; malformed
encoding returns `null` instead of throwing; prefix mode for layouts; params
merged root→leaf with leaf wins; optional segments backtrack correctly.

## 3. File-based discovery

- Derivation: `derivePageRoute` (`core/app/discover.ts:87`) maps
  `index.tsx` → directory root, `$param` → `:param`, lone `$` → splat, other
  segments verbatim (case preserved). Nested `$id` folders compose.
- Explicit form `definePage(path, …)` wins over the derived route
  (`pagesFromRegistry`, `pages.ts:52`).
- Duplicate patterns throw in `pagesFromRegistry` (per collector).
- Layout association: `layoutSegments` strips extension and trailing `/index`;
  `root.tsx` is the `[]` mirror (`pages/layout-resolution.ts:72-82`).
- Cross-platform: layout paths are normalized `\` → `/`; page derivation splits
  on both.
- Extensions accepted: `.tsx`, `.ts`, `.jsx`, `.js` (and `.mjs/.cjs` in layout
  segment stripping only). `.d.ts` and `.test.ts` excluded.

Weaknesses:

- A page file under `pages/**` is a page whether or not it exports a page; the
  registry only filters page-like units, so a helper file is silently ignored
  (fine) but a file exporting two pages registers both under different const
  names with the same derived route → duplicate error (fine, but the error
  message names consts, not files).
- Layout files accept any `.ts`, including non-components; `layoutComponent`
  then throws at request time (`layouts/admin/helpers.ts` would break
  `/admin/**`).
- There is no route-group convention (`(marketing)`), no route exclusion
  convention, and no co-location convention for non-route files (the current
  workaround is that non-page exports are ignored if they are not page-like).

## 4. Generation and type safety

Two generated artifacts:

1. `route-tree.gen.ts` (`cli/codegen/route-tree.ts`): `RouteTree` interface
   (RPC routes with input/output types), `PageTree` (page pattern → params),
   `routePaths`, `pagePatterns`, `layoutFiles`, and a `@kwivajs/client`
   `ClientRegister` augmentation.
2. `routes.gen.ts` (`cli/codegen/routes.ts`): route descriptors, `routeTree`,
   lazy `pageModules`/`layoutModules`, and the `@kwivajs/ui` `RegisteredPages`
   augmentation (`{ params }` per pattern).

Evaluation:

- Typed `Link to` and `params` work through declaration merging
  (`navigation/register.ts`) and are tested (`link-types.test-d.ts`).
- Search types do **not** flow: `SearchOf` exists but `Link`/`useNavigate`
  accept `Record<string, primitive>`; `validateSearch` output is not connected
  to the register.
- Loader return types do not flow into navigation or `usePage` props
  (runtime erases page generics to `Page<Record<string, unknown>>`).
- Optional params are marked optional in the register (`routes.ts:161-169`).
- Generation is deterministic (sorted), but two emitters mean two chances to
  drift; `route-tree.gen.ts` also includes RPC routes that `routes.gen.ts`
  does not.
- Stale generated files: `.kwiva/` is gitignored and regenerated on dev/build;
  nothing verifies that the committed source has no stale import of a removed
  route beyond TypeScript errors.

## 5. Runtime/build-time consistency

| Artifact                         | Source                          | Routes represented                 |
| -------------------------------- | ------------------------------- | ---------------------------------- |
| `route-tree.gen.ts` PageTree     | assembleApp + pagesFromRegistry | pages                              |
| `routes.gen.ts` routeDescriptors | assembleApp + pagesFromRegistry | pages + layouts + notFound         |
| `entry.client.tsx` page comments | discoverPageFiles (filesystem)  | page files (may include non-pages) |
| Server controller                | assembleApp + pagesFromRegistry | pages                              |
| `RegisteredPages`                | routes.gen.ts                   | pages                              |

The server tree is built at request boot from the runtime registry
(`pageTree` in `pages/tree.ts`), **not** from `routes.gen.ts`. The browser tree
comes from `routes.gen.ts`. They agree because both derive from the same
registry, but nothing structurally guarantees it. This is the route-drift
surface.

## 6. Recommendations

1. Emit one manifest (`routes.gen.ts`) and delete the parallel page scans; have
   the entry import the manifest (already does).
2. Add ambiguity detection to `buildTree`: compare compiled segment shapes, not
   just literal paths.
3. Compile the tree into a segment trie for matching, or at minimum index by
   first static segment. Keep the current API as the reference oracle in tests.
4. Normalize pathnames once (decode, collapse slashes, reject `..`) in a single
   function used by server and client.
5. Move layout association fully into the tree (see report 05).
6. Extend `RegisteredPages` with `search` and loader result types once the
   page-definition generics are threaded through codegen.
