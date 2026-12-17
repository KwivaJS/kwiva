# 00 — Repository and Package Inventory

Status: source-level reconnaissance of `@kwivajs/ui` at the working tree of
2026-12-16 (Bun 1.4.0, React 19.3.1, devalue 6.0.4).

Legend used across this report set:

- **Verified** — read in source or executed.
- **Documented** — stated in the docset but not proven by source.
- **Inferred** — reasoned from source paths; needs a runtime test.
- **Proposed** — part of the target architecture.

## 1. Package inventory

| Field                | Value                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------- |
| Name                 | `@kwivajs/ui`                                                                                 |
| Version              | 1.0.0 (`packages/ui/package.json`)                                                            |
| Type                 | ESM (`"type": "module"`)                                                                      |
| Engines              | Bun ≥ 1.4.0                                                                                   |
| Entry points         | `.` → `src/index.ts` / `dist/index.js`; `./server` → `src/server.ts` / `dist/server.js`       |
| Runtime dependencies | `@kwivajs/core`, `@kwivajs/http`, `devalue ^6.0.4`                                            |
| Peer dependencies    | `react >=19`, `react-dom >=19` (installed 19.3.1)                                             |
| Dev dependencies     | `@types/react`, `@types/react-dom`, `happy-dom`, `oxlint`, `react`, `react-dom`, `typescript` |
| Source size          | 5,850 LOC non-test across 42 files                                                            |
| Test size            | 3,318 LOC across 20 test files                                                                |
| Test result          | **122 pass, 0 fail, 337 expect() calls, 667 ms** (`bun test src`)                             |

## 2. Module dependency map

```
ui/
├── routing/      pure data + matcher (no engines, no fs)
├── pages/        definePage, registry, layout resolution, composition, ErrorBoundary
├── render/       SSR pipeline, document shell, streaming, assets, head merge, envelope
├── navigation/   browser runtime: hydration, visits, cache, history, Link, hooks, head, a11y
├── islands/      defineIsland / renderIsland / hydrateIslands (opt-in)
├── seo/          sitemap + robots helpers
├── index.ts      browser-safe barrel
└── server.ts     server-only subpath → render/server.ts
```

Verified cross-package edges (from imports):

- `@kwivajs/ui` → `@kwivajs/core` (discovery, context types, `@kwivajs/core/html`,
  `@kwivajs/core/guards`, `@kwivajs/core/standard-schema`).
- `@kwivajs/ui` → `@kwivajs/http` (HttpContext, Middleware, `@kwivajs/http/shared`
  for `resolveMiddlewareRefs` / `cspNonceFor`).
- `@kwivajs/cli` → `@kwivajs/ui` (codegen: `pagesFromRegistry`, `layoutSegments`).
- `@kwivajs/testing` → `@kwivajs/ui/server` (boot seam).
- `@kwivajs/client` ↔ `@kwivajs/ui` only through the opaque `QueryRendering` seam
  and the seed (`seed.query`).

No cycles. React and react-dom are peer-only and sealed to `packages/ui`.

## 3. Public API inventory (root barrel, `src/index.ts`)

Routing primitives: `buildTree`, `compileRoute`, `compareRank`,
`matchPattern`, `matchRoute`, `matchSegments`, `routeById` + route types.

Pages: `definePage`, `pageTree`, `pageDescriptors`, `pagesFromRegistry`,
`resolveLayouts`, `layoutComponent`, `layoutLoader`, `layoutSegments`,
`matchPath`, `resolveHead`, `redirect`, `notFound`, `badRequest`,
`PageRedirect`, `PageNotFound`, `PageBadRequest`, `ErrorBoundary`.

Rendering: `renderDocument`, `renderPage`, `renderRoute`, `renderHead`,
`renderErrorPage`, `renderNotFound`, `streamPage`, `serializeSeed`,
`escapeHtml`, `documentPrologue`, `documentPrologueWithSeed`,
`documentEpilogue`, `assetUrl`, `assetTags`, `parseAssetManifest`.

Islands: `defineIsland`, `renderIsland`, `hydrateIslands`, `disposeIslands`.

Navigation: `hydrateApp`, `parseSeed`, `applyHead`, `Link`, `compileHref`,
`setLinkPrefetcher`, `useNavigate`, `useLocation`, `useParams`, `useSearch`,
`useMatch`, `useNavigation`, `useBlocker`, `usePage`, `useRoute`, `useRouter`,
`createVisit`, `createRouterTimeline`, `prefetchRoute`, `refreshRoute`,
`readRouteCache`, `writeRouteCache`, `invalidateRoute`, `dedupeRouteFetch`,
`routeCacheKey`, `mergePreserved`, `resolvePage`, `resolvePageForState`,
`renderPageState`, `resolveModules`, `installScrollRestoration`,
`NavigationContext`, `RouterEvents`, `fetchEnvelope`, `readSnapshot`,
`writeSnapshot`, `pathnameOf`, `DEFAULT_STALE_TIME`, `DEFAULT_GC_TIME`.

SEO: `sitemap`, `sitemapResponse`, `robotsTxt`, `robotsResponse`.

Server subpath (`@kwivajs/ui/server`): `createPagesController`,
`discoverLayouts`.

## 4. Runtime entry-point inventory

| Entry           | Environment                  | Consumers                                                      |
| --------------- | ---------------------------- | -------------------------------------------------------------- |
| `src/index.ts`  | browser + server (parseable) | app code, CLI codegen, client bundle                           |
| `src/server.ts` | Bun server only              | CLI boot, `@kwivajs/testing` boot seam, todo example bootstrap |

Browser-reachable modules are gated by `test/functionality/browser-imports.test.ts`
(no root `@kwivajs/core` import outside server-only files).

## 5. Server/client dependency boundaries

- `render/server.ts` imports Bun-native filesystem helpers and `@kwivajs/http`; it
  is reachable only through `./server`.
- `render/route.ts` (reachable through the root barrel via `render/index.ts`)
  imports `@kwivajs/http/shared` and `@kwivajs/http` types. This is browser-parseable
  by design, but it means the server render pipeline is present in the browser
  module graph unless tree-shaken.
- `navigation/*` imports `react-dom/client` and browser globals; it is not
  guarded by a runtime environment check at import time.
- `islands/hydrate.ts` imports `react-dom/client`.

## 6. Build-time / runtime boundaries

- Build-time (CLI): `writeRouteTree`, `writeRoutes`, `discoverPageFiles`,
  `scanLayoutFiles`, `emitClientEntry`, `buildClientBundle` (Bun.build).
- Boot-time (server): `assembleApp`, `pagesFromRegistry`,
  `discoverLayouts`, `createPagesController`.
- Request-time: `renderRoute`, layout loaders, page loaders, document/stream.
- Browser-time: `hydrateApp`, visits, cache, Link/hooks.

## 7. Cross-package integration map

| Partner            | Integration                                                                             |
| ------------------ | --------------------------------------------------------------------------------------- |
| `@kwivajs/core`    | page discovery + route derivation, app context, session type, escaping, Standard Schema |
| `@kwivajs/http`    | HttpContext, Middleware, controller surface, CSP nonce, middleware refs, response cache |
| `@kwivajs/cli`     | route-tree codegen, client entry, Bun.build bundle, dev server                          |
| `@kwivajs/client`  | `QueryRendering` seam, `ClientProvider`, query cache seed                               |
| `@kwivajs/auth`    | session/user on `HttpContext` (indirect)                                                |
| `@kwivajs/testing` | boot seam wiring the pages controller                                                   |

## 8. Existing test coverage

20 test files under `packages/ui/src`, plus functionality gates at repo root:

- `test/functionality/ssr-route-pipeline.test.ts` — envelope v2, 400 before
  load, redirect, notFound, streamed seed ordering.
- `test/functionality/router-matcher.test.ts` — static > dynamic, splat,
  malformed encoding.
- `test/functionality/browser-imports.test.ts` — browser-safe core subpath use.
- `test/functionality/bundle-split.test.ts` — generated route types.

Unit coverage exists for routing, pages/compose, render (document response,
stream, route, renderer, layout data, page snapshot), navigation (visit,
router, navigation, link, hooks, head), islands (define, hydrate).

**Gaps verified by file listing:** no browser-level E2E for navigation,
back/forward, blockers or 404 hydration; no island/app-hydration integration
test; no benchmark in `bench/` for UI.

## 9. Documentation coverage

- `docs/framework/12-ui.md` (237 lines) covers pages, routing, layouts, SSR,
  hydration, navigation, streaming/islands/errors, assets/SEO, dev experience
  and refinement notes.
- ADR-0013 (convention assembly), ADR-0014 (file-based routes), ADR-0017
  (typed navigation) are the governing decisions.
- `packages/ui/README.md` mirrors the public surface.

Documented-vs-actual drift found: `12-ui.md:100-102` says back/forward re-fetch
the envelope, but `navigation/hydration.ts` restores `history.state.__kwiva`
snapshots without a network call.

## 10. Initial architectural observations

1. The package is genuinely isolated and the React seal is enforced.
2. The architecture is layered well: pure routing, shared page definitions,
   server render pipeline, browser runtime, optional islands.
3. Three independent page enumerations exist (CLI route-tree, CLI routes,
   entry page scan) plus runtime derivation in core discovery.
4. Two hydration models coexist (`hydrateApp` root vs per-island roots) and
   only the root model is wired into the generated entry.
5. Negotiated responses (HTML vs JSON on the same URL) carry no `Vary`.
6. The session object is serialized into browser-visible payloads.
