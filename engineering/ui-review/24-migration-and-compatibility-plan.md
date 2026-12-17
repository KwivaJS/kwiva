# 24 — Migration and Compatibility Plan

## 1. Governing rules

- Within the current major: additive only. The barrel-surface gate enforces the
  exported symbol set (it may only grow).
- Breaking changes (removals, renames, tightened validation) land at the next
  major with a one-major deprecation window.
- Internal module moves are free as long as public entry points are stable.
- Generated artifacts are gitignored; regeneration is the migration.

## 2. APIs to preserve

`definePage` (both forms), `defineIsland`, `renderRoute`, `renderDocument`,
`renderHead`, `renderErrorPage`, `renderNotFound`, `streamPage`,
`serializeSeed`, `assetUrl`, `assetTags`, `parseAssetManifest`,
`documentPrologue`, `documentPrologueWithSeed`, `documentEpilogue`,
`matchRoute`, `matchSegments`, `compileRoute`, `buildTree`, `redirect`,
`notFound`, `badRequest`, `Link`, `useNavigate`, `useLocation`, `useParams`,
`useSearch`, `useMatch`, `useNavigation`, `useBlocker`, `usePage`, `useRoute`,
`useRouter`, `createVisit`, `createRouterTimeline`, `hydrateApp`,
`parseSeed`, `applyHead`, `installScrollRestoration`, route cache helpers,
`createPagesController`, `discoverLayouts`, SEO helpers.

## 3. APIs to deprecate (keep for one major)

- `renderPage` → `renderRoute`.
- `matchPattern` → `matchSegments(compileRoute(p).segments, …)`.
- `prefetchRoute` (ui) → `prefetchRouteData`.
- `invalidateRoute` (ui) → `invalidateRouteCache`.
- `page.preload` → Link/prefetch policy (or implement it).

## 4. APIs to replace at the next major

| Current                                 | Replacement                  |
| --------------------------------------- | ---------------------------- |
| v1 envelope fields `component`, `props` | `pattern`, `matches[].data`  |
| raw `session` in seed/envelope          | `sessionView` allowlist      |
| history snapshot payloads               | `{url, cacheKey, scrollY}`   |
| `pageTree`/`pageDescriptors` public     | internal                     |
| mixed islands + root hydration          | exclusive modes (hard error) |
| `HydrationSeed.props`                   | `matches` only               |

## 5. Internal modules to remove

- `render/page-route.ts` (after `renderPage` removal).
- `pages/tree.ts` public adapters (move into codegen/render).
- `routing/match.ts` linear scan (becomes the oracle; compiled index is the
  runtime path).
- `navigation/visit-support.ts` split if the router machine absorbs it.

## 6. New modules

`routing/normalize.ts`, `routing/ambiguity.ts`, `render/executor.ts`,
`render/control-flow.ts`, `document/head-collector.ts`,
`router/machine.ts`, `router/prefetch.ts`, `hydration/seed.ts`,
`internal/server-only.ts`.

## 7. Generated artifacts

| Artifact                  | Migration                                          |
| ------------------------- | -------------------------------------------------- |
| `route-tree.gen.ts`       | keep for RPC route types; page patterns move out   |
| `routes.gen.ts`           | gains layout association and search/load types     |
| `entry.client.tsx`        | guarded hydration; imports one manifest            |
| `asset-manifest.gen.json` | gains per-route CSS and preload entries (additive) |

## 8. Compatibility risks

| Risk                             | Mitigation                                                                  |
| -------------------------------- | --------------------------------------------------------------------------- |
| Seed shape change                | keep `version: 2`, accept legacy fields on read for one major               |
| Envelope URL now includes search | clients already treat `url` as the browser URL; tests updated               |
| Session view redaction           | default allowlist keeps `id/userId/expiresAt/remember`; apps opt in to more |
| History snapshot slimming        | restore falls back to a visit when the cache entry is missing               |
| Layout resolution change         | keep the filesystem convention; dynamic mirrors start working               |
| Search-before-beforeLoad         | beforeLoad that relied on raw search still receives it as `rawSearch`       |
| Single manifest                  | old `route-tree.gen.ts` page exports kept until the next major              |
| Islands exclusivity              | dev error only in the first release, hard error in the next major           |

## 9. Sequencing

1. Additive fixes (Phase 1) ship as a patch/minor: no consumer changes needed.
2. One-manifest and executor refactors ship as a minor: generated files change,
   public API unchanged.
3. Deprecations ship in the same minor.
4. Removals and exclusivity errors ship in the next major.

## 10. Rollback

Every phase is independently revertible: no phase changes package boundaries
or the dependency graph. Generated artifacts regenerate on the next dev/build.
