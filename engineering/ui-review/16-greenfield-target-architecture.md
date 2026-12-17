# 16 — Greenfield Target Architecture

This report sets the existing implementation aside and designs `@kwivajs/ui`
from first principles for Kwiva's actual goals. It is deliberately independent
of the current code; report 17 reconciles it with what exists.

## 1. First principles

1. The URL is the application state; the router is the owner of URL semantics.
2. React is a rendering engine, not the owner of navigation or data.
3. Code that touches secrets runs on the server; code shipped to the browser is
   the smallest set that can make the document interactive.
4. One concept, one implementation, one home (the repo's Rule 11 and the
   "single source of truth" principle).
5. Types are generated from the filesystem once and flow to every consumer.
6. Rendering must be correct before it is fast; streaming is a correctness
   problem (status, errors, cancellation) before it is a latency feature.
7. Every abstraction must justify its existence against a platform or React
   capability.

## 2. Architecture questions and decisions

| #   | Question                                           | Decision                                                                                                     | Justification                                                                                                   |
| --- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| 1   | Router as a separate subsystem?                    | **Yes.** `routing/` is pure data; `router/` owns the runtime state machine.                                  | Testable in isolation, shared by server and browser.                                                            |
| 2   | Compile into a static route manifest?              | **Yes.** One generated manifest per app.                                                                     | Deterministic, typed, no runtime derivation drift.                                                              |
| 3   | Server and browser share one route representation? | **Yes.** Descriptors → `RouteTree` consumed identically.                                                     | Prevents divergence; already the current strength.                                                              |
| 4   | File-based routing entirely in the CLI?            | **No.** Derivation in core discovery, codegen in the CLI, consumption in UI.                                 | Preserves ADR-0014's ownership split; a single collection pass fixes the drift.                                 |
| 5   | `definePage` static or richer?                     | **Static frozen definition.**                                                                                | Tree-shakeable, introspectable by codegen, no runtime magic.                                                    |
| 6   | Layouts by filesystem path or route hierarchy?     | **Filesystem for authoring, route hierarchy at runtime.**                                                    | Dynamic mirrors work; resolution is O(depth).                                                                   |
| 7   | One unified pipeline for loading/middleware?       | **Yes.** Ordered stages in one executor with one error contract.                                             | Removes the current order inconsistencies.                                                                      |
| 8   | `beforeLoad` separate from middleware?             | **Keep as a stage, not a separate concept.**                                                                 | Middleware integrates with HTTP; `beforeLoad` is page-local and typed. Both get the same control-flow handling. |
| 9   | Same loader contract SSR/CSR?                      | **Yes.** Loaders execute on the server for documents and envelopes; the browser never re-executes them.      | Secrets stay server-side; one semantic.                                                                         |
| 10  | Standardized data envelope?                        | **Yes.** Versioned envelope with explicit `params`, `search`, `error`, `data`.                               | One transport contract; legacy aliases dropped at a major.                                                      |
| 11  | Streaming default or opt-in?                       | **Opt-in per route until the error contract lands; then default for routes that declare boundaries.**        | Status cannot be changed after the shell.                                                                       |
| 12  | Document rendering a separate subsystem?           | **Yes.** A `Document` contract with prologue/epilogue/head collector.                                        | Custom documents are an expected framework requirement.                                                         |
| 13  | Metadata before or during render?                  | **Before the shell.** Collected during route execution, serialized into the head.                            | Streaming cannot update the head after the shell.                                                               |
| 14  | Islands first-class?                               | **No.** Full-root hydration is canonical.                                                                    | React 19 already does selective hydration inside one root.                                                      |
| 15  | Islands optional?                                  | **Yes, as an explicitly exclusive mode**, never mixed with the root.                                         | Preserves the API without the double-owner hazard.                                                              |
| 16  | Standard application root?                         | **Yes.** One `hydrateRoot` per document.                                                                     | React's model.                                                                                                  |
| 17  | Initial router state serialization?                | One seed: `{version, url, routeId, pattern, params, search, head, sessionView, matches, query, layoutData}`. | No duplication; search and URL correct on first paint.                                                          |
| 18  | Route cache in the router?                         | **Yes**, behind an interface with scope, LRU bound and in-flight dedupe.                                     | Predictable memory and tenant safety.                                                                           |
| 19  | Prefetching?                                       | **Opt-in**, GET-only, deduped, cancelled, policy-aware, and documented as executing loaders.                 | No surprise server work.                                                                                        |
| 20  | Navigation blockers?                               | **Every navigation source**, async-aware, cancellable, with UI state.                                        | Back/forward must be blockable.                                                                                 |
| 21  | Route errors and boundaries?                       | Composed along the route tree; structured errors transported; server maps to status.                         | One model on both sides.                                                                                        |
| 22  | Code splitting?                                    | Route-level via generated module maps (keep), module load started in parallel with data fetch.               | Current design is good; remove the waterfall.                                                                   |
| 23  | Server/client boundaries enforced at build time?   | **Yes**: subpath entries + `server-only` marker + import gate.                                               | Conventions alone drift.                                                                                        |
| 24  | Expose React components directly?                  | Only `Link` (must render an anchor) and boundary components.                                                 | Everything else stays behind the render surface.                                                                |
| 25  | Smallest viable architecture?                      | `routing`, `pages`, `render` (server), `router` (browser), `document`, `islands` (optional), `seo`.          | Matches the actual responsibilities without a second engine.                                                    |

## 3. Subsystem boundaries

```
packages/ui/src
├── routing/        PURE, shared        types, compile, tree, match, normalize
├── pages/          shared              define-page, registry, layout definition, control flow
├── document/       shared (browser-safe) head collection, prologue/epilogue, escaping
├── render/         SERVER ONLY         route execution, query seam, stream, assets, envelope
│   └── server.ts   the ./server entry   controller, layout discovery
├── router/         BROWSER             state machine, history, visit, cache, link, hooks
├── hydration/      BROWSER             seed parsing, hydrateApp, head DOM, a11y, scroll
├── islands/        OPTIONAL            exclusive-mode island runtime
└── seo/            shared              sitemap, robots
```

Combined, not separate: matching + normalization; head collection + document
rendering; visit + cache (the cache is part of the navigation runtime);
hydration + history restore.

Not present at all: a second router, a custom reconciler, a virtual DOM, a
bundler, a CSS engine, a global state manager, RSC.

## 4. Architecture diagrams

### 4.1 Package architecture

```mermaid
flowchart LR
  subgraph shared [Shared / browser-safe]
    routing[routing]
    pages[pages]
    document[document]
    seo[seo]
  end
  subgraph server [Server-only: ./server]
    render[render pipeline]
    controller[pages controller]
    layouts[layout discovery]
  end
  subgraph browser [Browser runtime]
    router[router state machine]
    hydration[hydration]
    islands[islands optional]
  end
  routing --> pages
  pages --> render
  pages --> router
  document --> render
  document --> hydration
  render --> controller
  layouts --> controller
  router --> hydration
  islands --> hydration
  cli[@kwivajs/cli codegen] --> routing
```

### 4.2 Build-time architecture

```mermaid
flowchart TD
  FS[src/ui/pages + src/ui/layouts + modules] --> DISCOVER[core discovery: derive routes]
  DISCOVER --> COLLECT[one CLI collection pass]
  COLLECT --> MANIFEST[routes.gen.ts: descriptors, tree, module maps, RegisteredPages]
  MANIFEST --> ENTRY[entry.client.tsx]
  MANIFEST --> SERVER[server route table]
  ENTRY --> BUILD[Bun.build: splitting, hashing]
  BUILD --> ASSETS[asset-manifest.gen.json]
  MANIFEST --> TYPES[route types]
```

### 4.3 Server runtime

```mermaid
sequenceDiagram
  participant HTTP as @kwivajs/http
  participant C as Pages controller
  participant M as matchRoute
  participant X as Route executor
  participant R as React/Fizz
  participant D as Document
  HTTP->>C: request (HttpContext)
  C->>M: pathname
  M-->>C: RouteMatchResult
  C->>X: execute(match, ctx)
  X->>X: middleware
  X->>X: beforeLoad
  X->>X: validateSearch
  X->>X: layout loaders
  X->>X: page loader
  X-->>C: RouteResult {status, data, search, head, layouts}
  alt Accept: application/json
    C-->>HTTP: envelope (Vary: Accept)
  else document
    C->>R: render tree
    R-->>D: stream
    D-->>HTTP: document response (Vary: Accept)
  end
```

### 4.4 Browser runtime

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> matching: visit(url)
  matching --> blocked: blocker returns true
  matching --> loading: target resolved
  loading --> loading: pendingMs elapsed (pending UI)
  loading --> redirecting: 302 envelope
  redirecting --> loading: target (max 5)
  loading --> committing: envelope ready
  committing --> committed: history + state published
  committed --> idle
  loading --> failed: transport error
  failed --> idle: full reload fallback
  idle --> restoring: popstate
  restoring --> committed: snapshot valid
  restoring --> loading: no snapshot (replace)
```

### 4.5 Initial request

```mermaid
sequenceDiagram
  Browser->>HTTP: GET /posts/7?page=2
  HTTP->>Controller: ctx
  Controller->>Matcher: /posts/7
  Matcher-->>Controller: match
  Controller->>Executor: run stages
  Executor-->>Controller: data, search, head, layouts
  Controller->>React: render page + layouts
  React-->>Controller: stream
  Controller-->>Browser: HTML + seed (url with search) + Vary: Accept
```

### 4.6 Client navigation

```mermaid
sequenceDiagram
  Link->>Router: visit(/posts/8?page=1)
  Router->>Router: blockers
  Router->>Cache: lookup key(scope, url, deps)
  alt hit
    Cache-->>Router: envelope
  else miss
    Router->>Server: GET Accept: application/json
    Server-->>Router: envelope v2
  end
  Router->>Modules: ensure modules (parallel with fetch)
  Router->>History: push/replace + snapshot(key)
  Router->>React: setState
  Router->>Head: apply
```

### 4.7 Streaming

```mermaid
sequenceDiagram
  Controller->>React: renderToReadableStream(tree)
  React-->>Client: shell (prologue + seed + shell HTML)
  React-->>Client: suspense chunk 1
  React-->>Client: suspense chunk 2
  React-->>Client: epilogue (scripts)
  Note over Controller: status decided before shell; post-shell errors are in-document boundaries
```

### 4.8 Hydration

```mermaid
sequenceDiagram
  Browser->>Seed: parse window.__KWIVA__
  Browser->>Router: initial state (url, search, params)
  Browser->>React: hydrateRoot(#root)
  React-->>Browser: selective hydration on interaction
  Browser->>History: snapshot(cacheKey, not payload)
  Note over Browser: islands only in an exclusive mode; never inside #root
```

### 4.9 Route loading and caching

```mermaid
flowchart LR
  V[visit url] --> K[key = scope + pathname + deps/search]
  K --> H{cache hit and fresh?}
  H -- yes --> E[envelope]
  H -- no --> F{in-flight?}
  F -- yes --> J[join promise]
  F -- no --> N[fetch envelope]
  N --> W[write entry, bounded LRU]
  W --> E
  E --> C[commit]
```

### 4.10 Error propagation

```mermaid
flowchart TD
  ERR[thrown in stage] --> CF{control flow?}
  CF -- redirect --> R302[302 + Location / envelope]
  CF -- notFound --> R404[404 boundary]
  CF -- badRequest --> R400[400 boundary + field errors]
  CF -- no --> S{shell committed?}
  S -- no --> R500[500 document]
  S -- yes --> B[in-document error boundary + client retry]
```

## 5. Execution contracts (target)

**Initial request**

1. Normalize pathname once.
2. Match against the compiled tree.
3. Resolve page + layout chain from the match.
4. Create a per-request execution context (ctx, params, raw search, signal).
5. Middleware (may mutate ctx, may short-circuit, may throw control flow).
6. `beforeLoad` (receives raw + parsed search when a schema exists? Decision:
   parse search before `beforeLoad`; the schema is route-level and cheap).
7. Search validation → typed search.
8. Layout loaders root→leaf (or parallel by opt-in).
9. Page loader.
10. Head collection (layouts + page).
11. Status decision (control flow or success).
12. JSON envelope if negotiated, else document (query discovery if enabled,
    compose, stream).
13. Apply staged headers; always `Vary: Accept`.

**Client navigation**: blockers → resolve target → cache/fetch (module load in
parallel) → follow redirects → commit (history snapshot = cache key) → publish
(state, head, a11y).

**Prefetch**: policy check → cache check → dedupe fetch → write cache. No
history, no head, no state.

**Hydration**: parse seed → validate version → initial state (url/search/
params) → scope caches → `hydrateRoot` with `onRecoverableError` → write a
snapshot containing a cache key.

**Errors**: one `RouteResult` union (`ok | redirect | notFound | badRequest |
error`) produced by the executor and consumed by the HTTP adapter and the
browser.

## 6. Data contracts (summary)

| Contract          | Owner             | Lifetime        | Serialized             |
| ----------------- | ----------------- | --------------- | ---------------------- |
| `RouteManifest`   | codegen           | build → deploy  | no (module)            |
| `RouteNode`       | routing           | process         | no                     |
| `PageDefinition`  | app               | process         | no (module)            |
| `RouteExecution`  | render            | request         | no                     |
| `RouteResult`     | render            | request         | envelope subset        |
| `EnvelopeV2`      | render/navigation | request → visit | yes (JSON)             |
| `HydrationSeed`   | render/hydration  | document        | yes (devalue)          |
| `RouteSnapshot`   | history           | history entry   | yes (structured clone) |
| `RouteCacheEntry` | router            | tab session     | memory only            |
| `AssetManifest`   | build             | deploy          | yes (JSON)             |
| `IslandMarker`    | islands           | document        | yes (attribute)        |

Rules: server-only values never enter a serialized contract unless explicitly
placed in a `sessionView`; every serialized contract has a version and a
validator; snapshots store keys, not payloads.

## 7. Type architecture

```
file path ──core discovery──► RegisteredUnit.route
          ──codegen──► routes.gen.ts:
                          interface RegisteredPages {
                            "/posts/:id": { params: {id: string};
                                            search: {page?: number};
                                            load: {post: Post} }
                          }
          ──augmentation──► @kwivajs/ui register
Link<to> / useNavigate / useParams / useSearch / usePage all read the same register.
```

Demonstration:

```ts
<Link to="/posts/:id" params={{ id }} search={{ page: 2 }} />  // params/search checked
const { post } = usePage<"/posts/:id">().props;                 // loader output inferred
```

## 8. Runtime architecture

Server: one HTTP handler, the owned matcher, the executor, the React adapter,
the document composer. Browser: one root, one router state machine, one cache,
one head applier, optional exclusive islands. Shared: routing, page definitions,
head normalization, control flow, serialization contracts.

## 9. Migration strategy (summary; details in report 24)

- Preserve: `definePage`, `Link`, hooks, `matchRoute`, `buildTree`,
  `hydrateApp`, `renderRoute`, `streamPage`, seed format (versioned).
- Deprecate: `renderPage`, `pageTree`, `pageDescriptors`, `preload`, v1
  envelope aliases.
- Replace internally: layout association, route execution, history snapshots,
  cache implementation, entry generation.
- Generated artifacts: one `routes.gen.ts` supersedes `route-tree.gen.ts`
  (keep the latter for RPC route types until they move).
