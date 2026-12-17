# @kwivajs/ui

## 1.0.0

### Major Changes

- 6badfb6: Rebuild the owned router around one generated, ranked route tree shared by the
  server and browser. `Link` moves from `href` to typed `to`/`params`/`search`;
  add `validateSearch`, `beforeLoad`, route boundaries, envelope v2, abortable and
  deduplicated visits, a URL cache, zero-fetch history restore, prefetch,
  blockers, scroll/focus/announcements, view transitions, and a router event
  timeline. SSR emits the hydration seed in the prologue so streaming hydration
  can start early. No router engine was adopted and page authoring stays a single
  `definePage` in one file.
- 170b6d2: Coordinated 1.0.0 release of the framework packages. The public contract is
  the frozen 23-factory surface, the additive model IR, the DI/API standards in
  ADR-0138/0139, the runnable scaffold and the documented migration path from
  0.x. Optional adapters stay at 0.x until a maturity review.

### Minor Changes

- 7279845: Wave 6 of the architecture redesign: an additive `DurableQueueEngine` contract
  implemented by pg-boss with real lease/retry/fail and awaited persistence;
  federated search moved into `@kwivajs/data` with typed hits, weights and cursor
  pagination; one `PageSnapshot`
  contract, one `composeTree` and shared head semantics across server and client
  rendering; plus workspace-protocol internal dependencies and removal of the
  parked `.moon/` toolchain.
- b13a0cb: Harden the owned router to enterprise grade without adding an engine.
  Optional route segments (`/posts/:id?`) match zero or one segment anywhere in
  a path and rank between dynamic and splat routes; codegen marks their params
  optional in `RegisteredPages`; `compileHref` drops absent optional segments.
  Route trees now auto-parent each node to its nearest covering layout (an
  explicit `parentId` still wins) and the layout chain for a match follows tree
  ancestors instead of a prefix scan. Route cache keys are canonical (sorted
  search) and can be partitioned by a page's new `loaderDeps` fingerprint, with
  `gcTime` retention honored (default `DEFAULT_GC_TIME`) and dependency-aware
  `invalidateRoute`/`prefetchRoute`/`refreshRoute`. Slow soft visits publish the
  page's `pendingComponent` after `pendingMs` (default 1000ms). `useSearch`
  parses synchronous Standard Schema validators during render through the new
  `tryParseWithSchemaSync` core helper, removing the raw-search first paint.
  Layouts may export `load(ctx)`; the matched chain runs in parallel after
  middleware/search validation, results reach the page through
  `ctx.layoutData` and each layout through the `data` prop, and they travel in
  envelope v2 and the hydration seed (also restored from history snapshots).
- 66db855: Automatic SSR query-cache hydration. Buffered document renders now create one
  isolated query client per request, discovery-render the page tree so
  `useResource` / `useList` / `useInfiniteList` start their fetches, await them,
  and embed the dehydrated cache in the hydration seed; the browser restores it
  through `ClientProvider` on first render. `@kwivajs/ui` drives the lifecycle
  through the opaque `QueryRendering` seam and injects `queryClient` /
  `queryState` layout props, so TanStack Query stays sealed in `@kwivajs/client`.
  `@kwivajs/client` adds `flushQueryClient`, `clearQueryCache`,
  `createQueryRendering`, `ClientProviderProps`, and `SsrQueryRendering`; the
  shared boot seam configures the typed client in-process for server query
  calls. `kwiva new` generates `src/ui/layouts/root.tsx` with `ClientProvider`.
  Streaming renders and JSON envelopes keep their existing behavior.
- e4210f4: Use the audited `devalue` serializer for island props and parse them with
  `devalue.parse` on hydration. Rich values (Dates, `undefined`, BigInt) now
  round-trip, and `<` is never emitted raw. `serializeSeed` keeps its existing
  inline-script format.
- 86af377: Re-model the UI package into shared contracts, a server renderer, and a browser
  runtime. The hydration seed now uses `devalue` (with a legacy JSON fallback), so
  Dates, BigInts and Maps survive SSR without hydration divergence. Soft visits
  update document head metadata, preserve fresh server props, and honor plain
  anchor semantics for `target`, `download` and `rel="external"`. Head links use an
  attribute allowlist and URL-scheme checks; asset tags reject unsafe schemes;
  layout resolution is memo-friendly and prefers a named `Layout` export; island
  hydration is disposable; streaming propagates cancellation and `onError`; and
  scroll restoration is bounded and cancels pending frames. Adds `disposeIslands`.

### Patch Changes

- 0070b41: Wave 2 of the architecture redesign: shared background-work contracts in core
  (`RetryPolicy`, `OutboundMessage`, `retryDelay`), a mail transport registry that
  makes `MailConfig.transport` select providers at boot, config-driven transport
  installation in the shared boot seam, and route-envelope builders extracted so
  the route renderer stays within the size budget.
- 6badfb6: Move framework runtime packages to Bun-native filesystem, path, and crypto
  apis. Add shared Bun path/file helpers to `@kwivajs/core`; replace Node builtins
  in runtime code with `Bun.file`, `Bun.write`, `Bun.Glob`, Web Crypto, and
  `Bun.CryptoHasher`. Public behavior and serialized formats are unchanged.
  Documented exceptions remain for `AsyncLocalStorage`, legacy `scrypt$` hashes,
  and a small set of synchronous APIs that Bun cannot serve without changing
  public signatures.
- Update all runtime and toolchain package pins to their latest versions.
  `@elysia/eden` moves to `2.0.0-rc.2` to match the Elysia 2 RC server line;
  the Elysia and OpenAPI RC pins remain ahead of their 1.x `latest` tags.
  Transitive `cross-spawn` and `ws` were explicitly upgraded to clear all
  reported advisories. TypeScript stays on 6.0.3: v7 removes the compiler
  API used by Kwiva's functionality gates.
- db3c281: Publish fix: every package's `files` includes `src` so the `bun` export
  condition resolves from an installed tarball; `packages/cli/bin/kwiva` ships
  with the CLI. `@kwivajs/data` now declares PGLite as a runtime dependency (the
  dialect imports it unconditionally). `bun run verify:pack` packs all workspace
  packages, installs the CLI in a clean project, and runs `kwiva list`/`about`.
- db3c281: v1 Phase 1 — release integrity, app-owned database, graceful shutdown (ADR-0136/0137).

  - `@kwivajs/core`: `AppContext.database?: DatabaseSeam` (structural, no new
    `@kwivajs/*` dependency). `DatabaseSeam` is additive.
  - `@kwivajs/data`: `getKysely()` resolves the app-owned handle from the current
    app-context scope first; `configureDatabase()` becomes a deprecated shim.
  - `@kwivajs/http`: `OpenAPIOptions.enabled` plus `openAPI: false` on `bootApp`;
    `AppServer.shutdown()` drains `waitUntil` work then stops Elysia.
  - `@kwivajs/testing`: `bootAppFromRoot` installs the configured database handle
    and exposes `BootedRoot.shutdown()`; `src/config/openapi.ts` section;
    additive `WithAppContext.http` verb helpers.
  - `@kwivajs/cli`: published `files` now include `src` alongside `bin/kwiva`
    (full packed-install proof and the rest of the package graph are in
    `v1-packaging.md`).
  - `@kwivajs/ui`: removed an unused `RouteTree` import.
  - Repo gates: `bun run ci` now runs lint and example typecheck/test; ratchet
    baselines no longer self-heal (`KWIVA_UPDATE_BASELINES=1` to create);
    browser-reachable core-root imports are gated.
  - Elysia stays at `2.0.0-beta.30` with a signed risk acceptance (ADR-0136):
    no stable Elysia 2 exists and `2.0.0-rc.6` broke WebSocket tests.

- Updated dependencies
- Updated dependencies [6badfb6]
- Updated dependencies [0070b41]
- Updated dependencies [76fa9eb]
- Updated dependencies [911ae72]
- Updated dependencies [7279845]
- Updated dependencies [6badfb6]
- Updated dependencies [66db855]
- Updated dependencies [aeec933]
- Updated dependencies [ca040b2]
- Updated dependencies [e54653a]
- Updated dependencies [66db855]
- Updated dependencies [66db855]
- Updated dependencies [b13a0cb]
- Updated dependencies [6badfb6]
- Updated dependencies [66db855]
- Updated dependencies [e4210f4]
- Updated dependencies [e4210f4]
- Updated dependencies
- Updated dependencies [db3c281]
- Updated dependencies [db3c281]
- Updated dependencies [db3c281]
- Updated dependencies [86c427a]
- Updated dependencies [170b6d2]
- Updated dependencies [4443d2e]
  - @kwivajs/core@1.0.0
  - @kwivajs/http@1.0.0

## 0.2.0

### Minor Changes

- 511f51f: R2b Wave 3: client & UI depth.

  `@kwivajs/client` adds optimistic mutations with rollback, `useUpload`,
  `prefetchRoute`, cache persistence, and a single-flight token-refresh fetch;
  polling rides the query option passthrough. `@kwivajs/ui` adds error boundaries
  and error pages, streaming SSR, islands, an asset manifest, link prefetch,
  scroll restoration, and SEO helpers (canonical/robots/JSON-LD, sitemap,
  robots.txt).

### Patch Changes

- 511f51f: R1: group the UI source into domain folders and remove the unused
  `@kwivajs/auth` and `@kwivajs/client` dependencies. Public barrel unchanged.
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
  - @kwivajs/core@0.2.0
  - @kwivajs/http@0.2.0

## 0.1.0

### Minor Changes

- 7560bf3: Pages, layout resolution, typed navigation, and SSR.

### Patch Changes

- Updated dependencies [746a1ea]
- Updated dependencies [a76d6ec]
- Updated dependencies [711ad16]
- Updated dependencies [7560bf3]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [df47fd6]
- Updated dependencies [df47fd6]
- Updated dependencies [df47fd6]
- Updated dependencies [636e9be]
- Updated dependencies [939f7da]
- Updated dependencies [df47fd6]
  - @kwivajs/auth@0.1.0
  - @kwivajs/client@0.1.0
  - @kwivajs/core@0.1.1
  - @kwivajs/http@0.1.0

## 0.0.1

### Patch Changes

- Updated dependencies [eb99db8]
  - @kwivajs/core@0.1.0
  - @kwivajs/auth@0.0.1
  - @kwivajs/client@0.0.1
  - @kwivajs/http@0.0.1
