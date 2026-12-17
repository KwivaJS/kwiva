# 20 — Target Architecture (approved internal architecture)

This is the final architecture for `@kwivajs/ui`, reconciled with the existing
implementation (report 17) and detailed enough to implement without repeating
the audit.

## 1. Package structure

```
packages/ui/
├── package.json
├── src/
│   ├── index.ts                      # browser-safe public barrel
│   ├── server.ts                     # ./server entry (server-only)
│   ├── routing/                      # PURE, shared
│   │   ├── types.ts                  # RouteNode, RouteTree, RouteMatch, RouteMatchResult
│   │   ├── compile.ts                # pattern → segments/rank/params
│   │   ├── match.ts                  # matcher (oracle) + compiled index
│   │   ├── normalize.ts              # pathname normalization (single home)
│   │   ├── tree.ts                   # buildTree, ambiguity detection, layout association
│   │   └── index.ts
│   ├── pages/                        # shared definitions
│   │   ├── define-page.ts            # definePage, Page, PageHead, control flow
│   │   ├── registry.ts               # pagesFromRegistry
│   │   ├── layout.ts                 # layout definition resolution
│   │   ├── compose.ts                # one composition function
│   │   ├── error-boundary.ts
│   │   └── index.ts
│   ├── document/                     # shared, browser-safe
│   │   ├── head-fields.ts            # normalize, allowlist, URL policy, JSON-LD
│   │   ├── head-collector.ts         # merge + dedupe + templates
│   │   ├── document.ts               # prologue/epilogue, seed script, Document contract
│   │   └── index.ts
│   ├── render/                       # server pipeline (root barrel limited to pure helpers)
│   │   ├── route.ts                  # executor entry (thin)
│   │   ├── executor.ts               # ordered stages, RouteResult
│   │   ├── envelope.ts               # v2 wire shapes + error payload
│   │   ├── stream.ts                 # Fizz adapter: abort, backpressure, errors
│   │   ├── document-response.ts
│   │   ├── assets.ts
│   │   ├── query.ts                  # query seam driver (single-pass)
│   │   ├── errors.ts
│   │   ├── server.ts                 # createPagesController, discoverLayouts
│   │   └── index.ts
│   ├── router/                       # browser
│   │   ├── machine.ts                # explicit states/transitions
│   │   ├── history.ts                # namespaced snapshots (cache keys)
│   │   ├── visit.ts                  # navigation effects
│   │   ├── cache.ts                  # scoped bounded LRU
│   │   ├── prefetch.ts
│   │   ├── link.ts
│   │   ├── hooks.ts
│   │   ├── head-dom.ts
│   │   ├── a11y.ts
│   │   ├── scroll.ts
│   │   └── index.ts
│   ├── hydration/                    # browser
│   │   ├── seed.ts                   # parse + validate versioned seed
│   │   ├── hydrate-app.ts            # one root, onRecoverableError
│   │   └── index.ts
│   ├── islands/                      # optional, exclusive mode
│   ├── seo/
│   └── internal/
│       └── server-only.ts            # marker that throws in browser builds
├── test/                             # colocated unit tests remain; integration here
```

Classification:

- **Public modules:** root barrel (`index.ts`), `./server`.
- **Internal modules:** `internal/`, all `*.ts` not exported from a barrel.
- **Server-only:** `render/server.ts`, `render/executor.ts` (filesystem/process),
  `server.ts`.
- **Browser-only:** `router/*`, `hydration/*`, `islands/hydrate.ts`.
- **Build-time:** consumed by CLI codegen (`routing/tree.ts`, `pages/registry.ts`).
- **Generated:** `src/.kwiva/routes.gen.ts` (app-side).
- **Test modules:** `*.test.ts`, `*.test-d.ts`.

## 2. Core types (target)

```ts
// routing/types.ts (additive to today)
export interface RouteNode {
  readonly id: string;
  readonly kind: "layout" | "page" | "notFound";
  readonly path: string;
  readonly segments: readonly CompiledSegment[];
  readonly rank: readonly number[];
  readonly params: readonly string[];
  readonly mode: RouteMatchMode;
  readonly parentId: string | null;
  readonly children: readonly string[];
  readonly source: string;
  /** Layout ids covering this node, root → deepest (new). */
  readonly layoutIds?: readonly string[];
}

// render/executor.ts (new)
export type RouteResult =
  | {
      readonly kind: "ok";
      readonly status: 200;
      readonly data: unknown;
      readonly search: Record<string, unknown>;
      readonly head: PageHead;
      readonly layoutData?: LayoutData;
    }
  | {
      readonly kind: "redirect";
      readonly status: number;
      readonly location: string;
    }
  | { readonly kind: "not-found"; readonly message?: string }
  | {
      readonly kind: "bad-request";
      readonly message: string;
      readonly fields?: Record<string, string[]>;
    }
  | { readonly kind: "error"; readonly error: unknown; readonly status: 500 };
```

## 3. Execution contract (server)

```
renderRoute(ctx, options)
  ├─ normalize pathname
  ├─ match
  ├─ resolve page + layout chain
  ├─ execute stages in one try:
  │    1 middleware (may short-circuit with Response)
  │    2 parse search
  │    3 beforeLoad({ ctx, params, search, signal })
  │    4 layout loaders (root → leaf, parallel opt-in)
  │    5 page load({ ctx, params, search, layoutData, signal })
  │    6 head collect (layouts root→deep, page last; dedupe)
  ├─ RouteResult → HTTP mapping
  │    ok        → envelope or document
  │    redirect  → 302 + Location (origin policy) or envelope
  │    not-found → 404 shell / envelope / notFoundComponent
  │    bad-request → 400 + fields in envelope and boundary
  │    error     → 500 document/error boundary, logged
  └─ apply staged headers + Vary: Accept
```

Cancellation: `ctx.request.signal` is threaded to the signal in loaders and to
`renderToReadableStream` (`signal` option is not available on Fizz; cancellation
is propagated by cancelling the stream reader and skipping the epilogue).

## 4. Execution contract (browser)

States: `idle | matching | blocked | loading | pending | redirecting |
committing | committed | failed | cancelled | restoring`.

Rules:

- A new visit cancels the previous one (AbortController + sequence).
- Blockers run on every source, including popstate, and may be async; a
  blocked popstate restores the previous URL.
- Pending UI is derived from the `pending` state, not from a timer closure.
- Redirects are followed with `replace` and a cap; the final URL is committed.
- Commit writes `{version, url, cacheKey, scrollY}` to history, not payloads.
- `restoring` reads the snapshot; if the cache entry is gone, it loads.
- Errors transition to `failed`; the UI decides to retry or reload.

## 5. Data contracts

```ts
export interface EnvelopeV2 {
  readonly version: 2;
  readonly status: 200 | 302 | 400 | 404 | 500;
  readonly url: string; // pathname + search
  readonly routeId: string;
  readonly pattern: string;
  readonly params: Record<string, string>;
  readonly search: Record<string, unknown>;
  readonly head: Record<string, unknown>;
  readonly matches: ReadonlyArray<RouteDataEntry>;
  readonly session?: SessionView; // allowlisted
  readonly layoutData?: LayoutData;
  readonly redirect?: string;
}

export interface RouteDataEntry {
  readonly id: string;
  readonly data?: unknown;
  readonly error?: {
    readonly name: string;
    readonly message: string;
    readonly fields?: Record<string, string[]>;
  };
  readonly boundary?: "error" | "notFound" | "pending";
}

export interface HydrationSeed extends Omit<EnvelopeV2, "status" | "redirect"> {
  readonly props?: never; // matches carries data
  readonly query?: unknown;
}

export interface SessionView {
  // explicit allowlist, app-extendable
  readonly id: string;
  readonly userId: string;
  readonly expiresAt: number;
  readonly remember?: boolean;
  readonly [k: string]: unknown; // only what the app opts into
}

export interface RouteCacheEntry {
  data: EnvelopeV2;
  at: number;
  gcTime: number;
}
export interface AssetManifest {
  entry?: string;
  files?: Record<string, string>;
  css?: string[];
}
export interface IslandMarker {
  name: string;
  hydrate: "load" | "idle" | "visible" | "never";
  props: string;
}
```

Ownership: `EnvelopeV2`/`HydrationSeed` owned by `render`; `RouteCacheEntry` by
`router`; `AssetManifest` by `render/assets` + CLI build; `IslandMarker` by
`islands`. Lifetime: envelope per request/visit; seed per document; cache per
tab; manifest per deploy.

## 6. Type architecture

One register, augmented by `routes.gen.ts`:

```ts
declare module "@kwivajs/ui" {
  interface RegisteredPages {
    "/posts/:id": {
      params: { readonly id: string };
      search: { readonly page?: number };
      load: { readonly post: Post };
    };
  }
}
```

`Link`, `useNavigate`, `useParams`, `useSearch` and `usePage` all read
`RouterRegister["pages"]`. `definePage`'s generics are threaded through
`pagesFromRegistry` into the codegen collector so search and load types reach
the emitter.

## 7. Runtime architecture

- Server: one handler, one matcher, one executor, one React adapter, one
  document composer. Per-request isolation; no module-level request state.
- Browser: one root, one router machine, one cache, one head applier, optional
  exclusive islands. History snapshots are small.
- Shared: routing, page definitions, document/head normalization, control
  flow, wire shapes.

## 8. Public surface rules

- App-facing signatures never mention React types.
- `defineX` + `make:` pairing for every app-facing construct (ADR-0009).
- One package per concern; no new package without an ADR.
- Additive changes only within a major; deprecated APIs live one major.
