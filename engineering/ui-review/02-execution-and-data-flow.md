# 02 — Execution and Data Flow

All flows below were traced in source. Markers: **[V]** verified in code,
**[I]** inferred from the call path, **[D]** documented intent.

## 1. Development-time route discovery

```
src/ui/pages/**  ──core discovery (discoverFolderAt)──► RegisteredUnit{name,source,unit,route}
                 route = derivePageRoute(relativePath)          [V] core/app/discover.ts:87
src/ui/layouts/** ──scanLayoutFiles (CLI Bun.Glob)─────────────► string[]      [V] cli/codegen/route-tree.ts:228
src/ui/pages/**  ──discoverPageFiles (CLI walk, entry only)────► EntryPage[]  [V] cli/server/page-files.ts:27
                                │
      kwiva dev/build ──► writeRouteTree → src/.kwiva/types/route-tree.gen.ts [V] :348
                      ──► writeRoutes    → src/.kwiva/routes.gen.ts          [V] routes.ts:254
                      ──► emitClientEntry → src/.kwiva/entry.client.tsx      [V] build.ts:292
```

Observations:

- Three enumerations of the same page set plus the runtime registry. They are
  independently derived, so a page that is discovered but not emitted (or vice
  versa) drifts silently. Duplicate patterns throw only inside
  `pagesFromRegistry` (each collector uses it, so a duplicate fails all three).
- Invalid filenames: anything ending `.ts/.tsx` that is not a `.d.ts/.test.ts`
  is a page file; there is no naming validation beyond that. A stray helper
  module under `pages/` is imported as a unit.
- Route generation is deterministic: descriptors and ids are sorted
  (`route-tree.ts:165`, `routes.ts:125`), patterns sorted (`collectPages`).
- Incremental updates: the dev server regenerates on UI file changes and
  full-reloads over SSE (`12-ui.md:123-135`). No incremental codegen cache.

## 2. Production build

```
kwiva build
  └─ buildClientBundle(root)                                  [V] cli/server/build.ts:266
       ensurePanelPages
       writeRouteTree  (assembleApp + introspect all routes)
       writeRoutes     (assembleApp again + layouts)
       discoverPageFiles (third scan)
       scanLayoutFiles
       emit entry.client.tsx
       Bun.build({ entrypoints:[entry, stylesheet?], target:browser, splitting:true,
                   naming:{entry:client.[ext], chunk:chunks/[name]-[hash], asset:assets/[name]-[hash]},
                   jsx:automatic, plugins:[workspaceResolver], define:NODE_ENV })
       assetManifestFromOutputs → asset-manifest.gen.json
```

- Server/client separation is by entry: `entry.client.tsx` only imports browser
  code; `server.ts` is never imported by it.
- Code splitting: every page/layout is reached through `() => import(...)`
  (`routes.gen.ts` module maps), so Bun emits a chunk per module. Verified in
  `emitModuleMap`.
- CSS: a single stylesheet entrypoint; the manifest lists CSS globally.
- Source maps: Bun.build defaults (not configured explicitly).
- Build determinism: module maps sorted by id; Bun chunk hashes content-based.
- No build cache; `cleanBuildOutput` removes previous output except
  `.generation.json`.

## 3. Initial server request (exact order)

```
HTTP request
 └─ Elysia route match: one of the registered page patterns, or "/*"    [V] render/server.ts:47-53
     └─ the SAME handler → renderRoute(ctx, options)                     [V] render/route.ts:295
        1. scopedRequest(ctx)  → staged-header ctx + apply()             [V] scoped-request.ts:30
        2. pathname = new URL(request.url).pathname                      [V] route.ts:301
        3. matchRoute(tree, pathname)                                    [V] route.ts:302
        4. entry = pages.find(p => p.pattern === match.pattern)          [V] route.ts:306
        5. params = {...ctx.params, ...match.params, ...options.params}  [V] route.ts:309-311
        6. page middleware (named refs resolved per request)             [V] route.ts:312-317
        7. beforeLoad(ctx)                                              [V] route.ts:123
        8. validateSearch(searchParams) → ctx.search                     [V] route.ts:124-128
        9. layout loaders in parallel (all matched layouts)              [V] layout-data.ts:46-48
       10. page load(ctx)                                               [V] route.ts:133
       11. mergeHead(layouts, resolveHead(page, props), pathname)       [V] route.ts:324-328
       12. envelope = buildEnvelope(...)                                [V] route.ts:329-340
       13. Accept: application/json → JSON envelope response            [V] route.ts:341
       14. else documentResult:
             prepareQueryTree: up to 3 discovery renderToString passes
             + final composeTree render                            [V] query-render.ts:39-50
             buildSeed (props, session, head, query, layoutData)        [V] route-envelope.ts:97
             documentResponse → stream or buffered string              [V] document-response.ts:18
       15. scoped.apply(response) → staged headers                       [V] route.ts:343
```

Ordering inconsistencies found:

- `beforeLoad` runs **before** search validation and receives no parsed search
  (step 7 before 8).
- Middleware control flow (`redirect()` / `notFound()`) is not caught by the
  route pipeline; it escapes as a 500. Only `loadRoute`'s try/catch maps
  control flow, and middleware runs outside it.
- Route matching happens twice: Elysia matches the registered pattern, then
  `matchRoute` re-matches. Params come from the owned matcher, not Elysia.
- Layout loaders run after page search validation but before page `load`;
  layout loaders cannot see each other's data.
- The session is captured for the seed/envelope but never refreshed on the
  client from later envelopes.

## 4. Client navigation

```
Link click / navigate()
 └─ visit(url, options)                                        [V] navigation/visit.ts:268
     emit "start"
     blockers (async, sequential)                              [V] :257-266
     visitId = ++sequence; abort previous controller           [V] :277-279
     pending timer if target page has pendingComponent         [V] :284-289
     runVisit:
       cacheInputsFor (staleTime, loaderDeps, gcTime)          [V] visit-support.ts:66
       fresh cache hit? → use envelope (url stamped)           [V] :199-210
       else dedupeRouteFetch(fetchEnvelope(url), ...)          [V] :212-217
       sequence/abort guard                                   [V] :218-225
       302 → follow redirect (max 5, replace:true)            [V] :227-242
       ensureModules (lazy page/layout chunks)                 [V] :243-248
       commit:
         resolve route metadata from tree/envelope            [V] :72-89
         props = mergePreserved(prev, data, preserveState)     [V] :139
         session = runtime.current().session                  [V] :140  ← envelope.session ignored
         pushState/replaceState + writeSnapshot               [V] :169-174
         publish → onState (React setState) + applyHead + a11y [V] :92-110
         emit "finish"
```

Where the server participates: every field of the envelope (props, head,
search, layoutData, status, redirect) is produced by the server; the browser
never re-runs `beforeLoad`, middleware, search validation or loaders. The
client-side `useSearch` re-parses the already-validated search with the page
schema.

Popstate:

```
popstate → readSnapshot(history.state.__kwiva)
  valid snapshot for this URL → restore PageState, applyHead, scrollTo(scrollY)   [V] hydration.ts:158-176
  else → visit(url, { replace: true })                                            [V] :177
```

Blockers are not consulted on either branch.

## 5. Hydration

```
server document
  prologue: <head>… + <script>window.__KWIVA__ = seed</script> + <div id="root">
  body: rendered React tree
  epilogue: </div> + <script type=module src=client> + extras
browser entry:
  match = matchRoute(routeTree, location.pathname)
  pageId = matches.at(-1)?.node.id ?? routeTree.pageIds[0]      [V] build.ts entry lines
  await page module + matched layout modules
  hydrateApp:
    parseSeed(window.__KWIVA__)                                [V] hydration.ts:328
    scopeRouteCache(identityOf(seed.session))                   [V] :330
    initial PageState (url=seed.url, search={} when matches)    [V] :338-346
    writeSnapshot(window.history, initial)                      [V] :347-359
    applyHead(initial.head)                                     [V] :360
    hydrateRoot(#root, <NavigatedTree …>)                       [V] :364
```

Mismatch risks: initial `search` is `{}` even when the URL has a query string;
`initial.url` is the server's pathname-only URL; island markers inside the root
would be double-hydrated by `hydrateIslands`; no `onRecoverableError`.
On an unmatched URL, the entry preloads `routeTree.pageIds[0]` and
`resolvePageOrFallback` has no `/404` page to fall back to unless the app
bundles one.

## 6. Error and recovery paths

| Case                           | Behavior                                                           | Evidence                                           |
| ------------------------------ | ------------------------------------------------------------------ | -------------------------------------------------- |
| Route not found                | HTML shell / JSON notFoundEnvelope / bundled `/404` on client      | [V] route.ts:303-308, renderer.ts:96, visit.ts:227 |
| Loader exception (non-control) | propagates → HTTP error handler (500 document)                     | [V] route.ts:149                                   |
| Middleware exception           | same (control flow not mapped)                                     | [V] route.ts:312                                   |
| Redirect                       | document: 302 + Location; JSON: 302 envelope; client follows       | [V] route.ts:190-224, visit.ts:227-242             |
| Search invalid                 | 400 envelope without error detail; client silently uses raw search | [V] route.ts:56-67, hooks.ts:110                   |
| Render failure (sync)          | errorComponent rendered on the server with no-op reset             | [V] route.ts:92-103                                |
| Streaming failure after shell  | stream error swallowed; epilogue appended; status stays 200        | [V] stream.ts:126-129                              |
| Hydration failure              | unhandled exception in entry or React console error                | [I] hydration.ts:364                               |
| Failed navigation              | full `window.location.assign(url)` reload                          | [V] visit.ts:307                                   |
| Failed prefetch                | caught and ignored                                                 | [V] visit.ts:335                                   |
| Asset loading failure          | manifest falls back to raw name / no tag                           | [V] assets.ts:77-80                                |
| Back/forward                   | snapshot restore without fetch                                     | [V] hydration.ts:158-176                           |
| Cancelled request              | browser visit aborts fetch; server render not aborted              | [V]/[I]                                            |

## 7. Lifecycle table

| Stage                   | Server                       | Browser                     | Shared code                        |
| ----------------------- | ---------------------------- | --------------------------- | ---------------------------------- |
| Route enumeration       | assembleApp                  | generated tree              | derivePageRoute, pagesFromRegistry |
| Matching                | matchRoute                   | matchRoute / resolvePage    | routing/match.ts                   |
| Layouts                 | resolveLayouts (URL prefix)  | resolveLayouts (URL prefix) | pages/layout-resolution.ts         |
| Search validation       | yes (schema)                 | re-parse in useSearch       | standard-schema                    |
| Middleware / beforeLoad | yes                          | never                       | definePage                         |
| Loaders                 | yes                          | never (envelope only)       | definePage                         |
| Head                    | merge + markup               | normalize + DOM apply       | head-fields.ts                     |
| Rendering               | Fizz                         | React DOM hydrate           | React                              |
| Data transport          | devalue seed / JSON envelope | parse / fetch               | devalue                            |
