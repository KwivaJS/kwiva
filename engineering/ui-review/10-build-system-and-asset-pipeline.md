# 10 — Build System and Asset Pipeline

## 1. Build architecture (verified)

`buildClientBundle` (`packages/cli/src/server/build.ts:266`) is the whole client
build:

1. `ensurePanelPages` (panel pages on disk).
2. `writeRouteTree` → `src/.kwiva/types/route-tree.gen.ts` (RPC route types,
   page patterns, layout files, client register).
3. `writeRoutes` → `src/.kwiva/routes.gen.ts` (descriptors, `routeTree`, lazy
   module maps, `RegisteredPages`).
4. `discoverPageFiles` → informational page list for the entry.
5. `scanLayoutFiles` → layout list.
6. Emit `src/.kwiva/entry.client.tsx`.
7. `Bun.build`:
   - entrypoints: `entry.client.tsx` (+ stylesheet entry if configured)
   - `target: browser`, `format: esm`, `splitting: true`
   - naming: `client.[ext]`, `chunks/[name]-[hash].[ext]`,
     `assets/[name]-[hash].[ext]`
   - JSX automatic with `importSource: react`
   - workspace resolver plugin for `@kwivajs/*`
   - `process.env.NODE_ENV` defined
8. Write `asset-manifest.gen.json`.

Production packaging copies `src/.kwiva/dist` into `dist/` including the
manifest. Dev serves the same directory.

Strengths: real bundling with route-level splitting, content hashing,
deterministic naming, one manifest, no Vite dependency.

Weaknesses:

- Three page enumerations before bundling (report 03).
- No SSR bundle: the server runs TS source through Bun. Fine for Bun-native
  deployment; not portable to Node-only hosts without a separate server build.
- No source-map configuration (Bun defaults; production maps not explicitly
  turned on).
- No build cache; every build re-runs `assembleApp` twice and rebundles.
- CSS is one global entrypoint; route chunks' CSS is not associated with
  routes in the manifest.
- The entry uses top-level `await` for the initial route's modules; Bun
  supports it, but it delays first execution until the initial chunks load.

## 2. Server/client module boundaries

Enforcement today:

- `engine-imports.test.ts`: React only inside `packages/{ui,client,auth,ui-kit,panel}`;
  `react-dom` only in ui/client/ui-kit; devalue only in ui.
- `browser-imports.test.ts`: browser-reachable code must not import the root
  `@kwivajs/core` barrel (only subpaths), with `render/server.ts` exempt.
- Package `exports`: `./server` is a separate subpath.
- The client entry imports only `@kwivajs/ui` root, `@kwivajs/client`,
  `@kwivajs/http` (via ui types), not `./server`.

Gaps:

- No explicit `server-only` marker module convention; the boundary is enforced
  by path allowlists and review.
- The root barrel re-exports server-rendering functions (`renderRoute`,
  `renderPage`, `streamPage`, `renderDocument`) that import `@kwivajs/http/shared`.
  They are browser-parseable but are server pipeline code in the browser graph
  (tree-shaken in practice, not structurally excluded).
- Secrets: loaders run server-side only, so env secrets cannot leak through
  loader code unless returned as props. No build-time scan for `process.env`
  in page modules.

Recommendation: add a `import "server-only"`-style marker (a tiny module that
throws when imported in a browser build) and split `render/index.ts` into
`render/browser.ts` (document helpers, assets, head) and the server pipeline
behind `./server` or a `./render/server` subpath.

## 3. Code splitting

- Route-level: each page/layout is a dynamic import in `routes.gen.ts`;
  `resolveModules` loads the match chain on first visit.
- Shared chunks: Bun splits shared deps automatically.
- Island-level: not applicable unless islands are used; island components are
  bundled with the page that renders them.
- Prefetching chunks: the initial route's chunks are preloaded with
  top-level await; other routes load on visit (`ensureModules`) with no
  prefetch of the chunk on hover (only the envelope is prefetched, if wired).
- Waterfalls: visit → envelope fetch → module load → render. The module load
  happens after the data arrives; a parallel load would improve latency.

## 4. Asset manifest

`AssetManifest { entry?, files?, css? }`:

- Values are relative to the output directory; the host chooses a prefix.
- `assetUrl(manifest, name)` resolves logical names.
- `assetTags(manifest, entry)` emits global CSS `<link>`s and the entry
  script, filtered by a relative/http(s) scheme check.
- Bun outputs are classified: CSS by extension, entry-point as `client` and
  `client.js`, chunks as `chunk:<name>`.

Gaps: no integrity hashes, no modulepreload for route chunks, no per-route CSS
association, no font/image classification (they fall into `assets/` and are
not in the manifest), no deployment-version consistency check (a stale manifest
can reference deleted chunks).

## 5. Deployment architecture

- **Bun standalone / container:** fully supported (server runs TS through Bun;
  client assets served from `dist/`).
- **Reverse proxy / CDN:** supported if the host sets long-lived caching for
  hashed assets and no-cache for documents; the framework does not set cache
  headers. `Vary: Accept` is missing (critical for shared caches).
- **Serverless-like environments:** not verified. The render path uses Bun
  filesystem in `./server` and `@kwivajs/http`'s Bun server; portability is not
  claimed.
- **Static hosting:** only the client bundle is static; pages need a server
  (no prerender mode).
- **Development:** `kwiva dev` with SSE reload.

## 6. Findings

High: triple enumeration; no Vary; no per-route CSS/preload.
Medium: server render pipeline in the browser barrel; no SRI; no source-map
policy; no prerender/static output; module load after data fetch.
