# @kwivajs/client

## 1.0.0

### Major Changes

- 170b6d2: Coordinated 1.0.0 release of the framework packages. The public contract is
  the frozen 23-factory surface, the additive model IR, the DI/API standards in
  ADR-0138/0139, the runnable scaffold and the documented migration path from
  0.x. Optional adapters stay at 0.x until a maturity review.

### Minor Changes

- 6badfb6: Wave 1 of the architecture redesign: one canonical error contract in core
  (`ERROR_STATUS`, `statusForCode`, `codeForStatus`, `normalizeError`) consumed by
  http and client; one transport-parameterized pipeline path for auto-REST routes
  with an opt-in `permission` ability enforced through an AppContext checker
  (`installPermissionChecker`); declarative route permissions on `RouteOptions`;
  and one shared config-section application path used by both the CLI dev path
  and the test boot seam.
- 911ae72: Wave 4 of the architecture redesign: a first-class event bus with middleware
  and pluggable drivers; one client route codec and form writes through the
  mutation invalidation path; MCP tool providers, duplicate-name rejection and a
  mountable controller; storage value objects with opt-in recording, explicit
  tenant scoping and disposal; boot-built `AuthRuntime` and `JobRuntime`;
  `defineCommand` moved into core; and uniform provider installers for Better
  Auth, pg-boss, Resend and SMTP.
- e4210f4: Use TanStack's `query-persist-client-core` for query-cache persistence.
  `enableCachePersistence` keeps its signature, clock seam, and throttle while
  delegating the persisted envelope and dehydration to the official persister.
  React Query is aligned to 5.108.0 with the persister package.
- 86af377: Re-model the client into three explicit layers (transport, cache/query, realtime).
  Client failures are now real `KwivaError`-based errors; route proxies are memoized;
  token refresh no longer starts a second refresh after a retried 401; cache
  persistence uses the official TanStack persisted envelope with a version buster;
  query keys are canonical; mutation invalidation rides TanStack `meta` so
  concurrent calls no longer race; family-targeted optimistic updates match their
  family key; `useForm` reads current data/transform; uploads use distinct file
  field names; and exhausted WebSocket sockets leave the aggregate registry.
  `@kwivajs/http` is now a dev dependency (test-only).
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

### Patch Changes

- fd38f28: Send request bodies on `DELETE` calls. Eden Treaty treats DELETE's first
  argument as the body, so `callRoute` now uses the `(body, options)` form for
  DELETE instead of the GET/HEAD query-only form. Query parameters, headers, and
  per-call fetch options continue to pass through the second argument.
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

- 511f51f: R1: move the client config into `config/` and the route-tree types into
  `route-types.ts`, and add the `hooks/` domain barrel. Removes the unused
  `@kwivajs/auth` and `elysia` dependencies. Public barrel unchanged.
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

- 7560bf3: Typed client, data hooks, WebSocket hooks, useForm.

### Patch Changes

- Updated dependencies [746a1ea]
- Updated dependencies [a76d6ec]
- Updated dependencies [711ad16]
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
  - @kwivajs/core@0.1.1
  - @kwivajs/http@0.1.0

## 0.0.1

### Patch Changes

- Updated dependencies [eb99db8]
  - @kwivajs/core@0.1.0
  - @kwivajs/auth@0.0.1
  - @kwivajs/http@0.0.1
