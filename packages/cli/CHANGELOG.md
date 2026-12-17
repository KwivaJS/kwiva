# @kwivajs/cli

## 1.0.0

### Major Changes

- 170b6d2: Coordinated 1.0.0 release of the framework packages. The public contract is
  the frozen 23-factory surface, the additive model IR, the DI/API standards in
  ADR-0138/0139, the runnable scaffold and the documented migration path from
  0.x. Optional adapters stay at 0.x until a maturity review.

### Minor Changes

- App feature modules (ADR-0108): `defineModule` and `src/modules/<scope>/` discovery in core, scoped identity and module route prefixes, module config and context bags, module-aware boot, `assertUniqueRoutePaths`, and `make:module` / `--module` CLI generators with module-aware loaders.
- 66db855: Modernize the Kwiva Framework CLI presentation.

  - Add a compact **Kwiva Framework** banner on command discovery, honoring JSON,
    quiet, no-ansi, non-TTY, nested, and MCP-safe output.
  - Source `CLI_VERSION` from `@kwivajs/cli/package.json`, print
    `Kwiva Framework v<version>`, and support `kwiva version`, `kwiva --version`,
    `kwiva -V`, `--version --json`, `--version --quiet`, and `kwiva about --json`.
  - Add safe color handling (`NO_COLOR`, `FORCE_COLOR`, `TERM=dumb`,
    `--no-ansi`, TTY/JSON/quiet), styled help, namespace-grouped command listing,
    and public `renderBanner`.
  - Keep `formatCommandList` / `formatCommandHelp` plain-text defaults and
    `CommandIO` unchanged.

- 66db855: R4 CLI application shell and command contract (ADR-0133–0135).

  - BREAKING: `defineCommand` is a single `{ signature, handle(ctx) }` contract;
    the old `name`/`options`/`handler` record is removed.
  - Removed `optionKind`, `CommandOption`, `CommandOptionKind`,
    `CommandOptionValue`, and `CommandOptions`. Parsed option values are exposed as
    `ParsedOptionValue` / `ParsedOptions`.
  - Artisan-style signatures support `{arg}`, `{arg?}`, `{arg=default}`,
    `{arg*}`, `{arg?*}`, `{--flag}`, `{--opt=}`, `{--opt=default}`, shortcuts,
    arrays, and `: description`. Canonical verbs use `migrate`, `migrate:status`,
    `migrate:rollback`, `db:seed`, `new`, etc.; legacy names are aliases.
  - Central `run(argv)`, registry, namespace grouping, `list`, `help <cmd>`,
    `about`, global flags, lifecycle events, `callCommand(..., { buffer })`,
    `ctx.call`/`ctx.callSilently`, and `ctx.trap` cleanup.
  - First-class make commands (`make:model`, `make:crud`, ...), external stubs
    (`stub:publish`, `stub:list`), `--force`, `--dry-run`, `--check`, `--test`,
    nested names, and companion flags.
  - Terminal I/O layer sealed to `@kwivajs/cli`: `yoctocolors`, `cli-table3`, and
    `@clack/prompts`; `@clack/core` removed; `--json`, `--quiet`, `--no-ansi`,
    TTY/`NO_COLOR`, framed errors, tables, `task`, `twoColumnDetail`, progress.
  - New built-ins: `about`, `env`, `config:show`, `config:cache`, `config:clear`,
    `event:list`, `schedule:*`, `queue:*`, `stub:*`, `route:list` filters,
    `doctor --json`, `key:generate --force`.
  - `writeConstruct` is async; no `Bun.spawnSync` in generators.
  - `queueCommand` is deferred; see ADR-0135.

- d729c3e: CLI CSS pipeline: detect a conventional stylesheet entry (`src/ui/styles.css`
  or `src/styles.css`), compile Tailwind v4 via the app-local `@tailwindcss/cli`
  when `@import "tailwindcss"` is present, include the compiled `.css` as a
  Bun.build entrypoint, and record it in `asset-manifest.gen.json` `manifest.css`
  so `assetTags()` injects `<link rel="stylesheet">` automatically (no static
  controller, no `pageHead.link`). Plain CSS passes through untouched; apps
  without a stylesheet are unaffected. Dev rebuilds also trigger on CSS changes.

  CLI changes are additive and framework-only; no helpdesk example changes are
  part of this package. The `helpdesk-app` example additionally consolidates
  notification mail onto `src/app/mail`, vendors a no-Radix Tailwind/shadcn UI
  kit, and fills every config section (including new `src/config/logger.ts`) —
  it is a private example, not published.

- 66db855: Deep event-handling refactor (ADR-0132): one framework-internal bus installed
  from `src/config/events.ts`; `src/app/listeners/` is a discovered unit kind and
  `defineListener` is inert until the kernel mounts it with an `AppContext`.
  Events gain catalog names, per-event middleware, after-commit delivery,
  priority/`once` subscriptions, `emitMany` and introspection. The bus adds
  wildcard listeners, `defer()`, fakes and an injected transaction/queue seam.
  Explicit helpers (`emit`, `emitIf`, `emitUnless`, `emitUntil`, `listen`,
  `listenPattern`, `eventBus`, `eventList`, `defer`) and stronger fakes
  (`assertEmittedTimes`, `assertListening`, `fakeFor`, `resetEvents`) are exported.
  `make:listener` now writes to `src/app/listeners/`.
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
- 6badfb6: Rebuild the owned router around one generated, ranked route tree shared by the
  server and browser. `Link` moves from `href` to typed `to`/`params`/`search`;
  add `validateSearch`, `beforeLoad`, route boundaries, envelope v2, abortable and
  deduplicated visits, a URL cache, zero-fetch history restore, prefetch,
  blockers, scroll/focus/announcements, view transitions, and a router event
  timeline. SSR emits the hydration seed in the prologue so streaming hydration
  can start early. No router engine was adopted and page authoring stays a single
  `definePage` in one file.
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
- 86c427a: Phase 3 v1 readiness: documented DI contract (boot singletons, named overrides,
  per-request resolvers), generated public API reference, non-empty unit seams,
  `QueryValues` typing and `ctx.html`, a runnable `kwiva new` scaffold with
  `startApp`, global `-h`, real generated-construct smoke tests, and `withApp`
  HTTP helpers with a nested-reuse option.

  `ctx.query` now admits `string | string[]`; strict consumers that assumed a
  single string must narrow. The pinned Elysia beta still collapses repeated keys
  to the last value.

- 4443d2e: Add `@kwivajs/workflows`: durable, resumable workflows backed by OpenWorkflow
  (ADR-0140). `defineWorkflow` ships with `kwiva make:workflow` and discovery
  from `src/app/workflows/`; the runtime initializes explicitly from
  `src/config/workflows.ts` (Postgres only — no SQLite backend), and
  `kwiva workflows:work` runs a Postgres-backed worker with graceful shutdown.
  `@kwivajs/core` learns the `workflows` unit kind and additive app registration;
  `@kwivajs/testing` validates the config section; `@kwivajs/cli` gains the worker
  command and generator. The OpenWorkflow engine and its Postgres driver are
  sealed inside `@kwivajs/workflows`, and the test harness uses an in-memory
  backend fake instead of any SQLite storage.

### Patch Changes

- `kwiva workflows:work` applies the app's `database` config section before
  initializing the workflow backend, so workflow steps can use `@kwivajs/data`'s
  ambient database handle. The missing-config hint mentions `DATABASE_URL`.
  Module pages resolve to `../modules/<scope>/ui/pages/...` in the generated
  browser entry.
- 6badfb6: Wave 1 of the architecture redesign: one canonical error contract in core
  (`ERROR_STATUS`, `statusForCode`, `codeForStatus`, `normalizeError`) consumed by
  http and client; one transport-parameterized pipeline path for auto-REST routes
  with an opt-in `permission` ability enforced through an AppContext checker
  (`installPermissionChecker`); declarative route permissions on `RouteOptions`;
  and one shared config-section application path used by both the CLI dev path
  and the test boot seam.
- 6badfb6: Move framework runtime packages to Bun-native filesystem, path, and crypto
  apis. Add shared Bun path/file helpers to `@kwivajs/core`; replace Node builtins
  in runtime code with `Bun.file`, `Bun.write`, `Bun.Glob`, Web Crypto, and
  `Bun.CryptoHasher`. Public behavior and serialized formats are unchanged.
  Documented exceptions remain for `AsyncLocalStorage`, legacy `scrypt$` hashes,
  and a small set of synchronous APIs that Bun cannot serve without changing
  public signatures.
- e4210f4: Delegate `make:*` generator case conversion to `change-case`, sealed in
  `@kwivajs/cli`. Public CLI exports are unchanged; `toSnakeCase` in `@kwivajs/core`
  remains untouched because it is part of the frozen model IR.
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
- Updated dependencies [66db855]
- Updated dependencies [fd38f28]
- Updated dependencies [6badfb6]
- Updated dependencies [66db855]
- Updated dependencies [fd38f28]
- Updated dependencies [e4210f4]
- Updated dependencies [86af377]
- Updated dependencies [aeec933]
- Updated dependencies [ca040b2]
- Updated dependencies [e54653a]
- Updated dependencies [66db855]
- Updated dependencies [e4210f4]
- Updated dependencies [e4210f4]
- Updated dependencies [66db855]
- Updated dependencies [66db855]
- Updated dependencies [b13a0cb]
- Updated dependencies [6badfb6]
- Updated dependencies [66db855]
- Updated dependencies [66db855]
- Updated dependencies [e4210f4]
- Updated dependencies [e4210f4]
- Updated dependencies [e4210f4]
- Updated dependencies [86af377]
- Updated dependencies
- Updated dependencies [db3c281]
- Updated dependencies [db3c281]
- Updated dependencies [db3c281]
- Updated dependencies [86c427a]
- Updated dependencies [170b6d2]
- Updated dependencies [4443d2e]
- Updated dependencies
  - @kwivajs/core@1.0.0
  - @kwivajs/http@1.0.0
  - @kwivajs/testing@1.0.0
  - @kwivajs/auth@1.0.0
  - @kwivajs/client@1.0.0
  - @kwivajs/mail@1.0.0
  - @kwivajs/ui@1.0.0
  - @kwivajs/events@1.0.0
  - @kwivajs/jobs@1.0.0
  - @kwivajs/mcp@1.0.0
  - @kwivajs/storage@1.0.0
  - @kwivajs/data@1.0.0
  - @kwivajs/workflows@1.0.0

## 0.3.0

### Minor Changes

- 6f5c6f8: M8: add the remaining framework commands — `create` (app scaffold),
  `migrate`, `migrate:generate`, `migrate:status`, `migrate:down`, `seed`,
  `task`, `route:list`, and `key:generate` — with help coverage and tests.

## 0.2.0

### Minor Changes

- 511f51f: M11 data platform: storage, cache/KV, search and MCP.

  `@kwivajs/core` gains tenant-aware `cache`/`kv` facades over Keyv v6 with tag
  invalidation and single-flight `wrap`, plus additive model-IR search options and
  new `STORAGE_*`/`SEARCH_NOT_CONFIGURED` error codes. `@kwivajs/data` adds
  `db.searchable(...)`, `.search()` with ranked/highlighted results and
  `reindexSearch`. `@kwivajs/storage` is a new package exposing disks over the
  sealed Files SDK (local/memory/s3/gcs/azure/vercel-blob, signed URLs, tenant
  prefixes, fakes). `@kwivajs/search` validates config and federates searches.
  `@kwivajs/mcp` exposes model/controller tools over MCP v2 with policy, tenant and
  audit semantics. `@kwivajs/http` maps the new error codes and `@kwivajs/cli` adds
  `storage:sync`, `storage:clear`, `search:reindex`, `mcp`, `mcp:print-config`,
  `doctor` and `make:mcp-tool`.

- 511f51f: R2a: add `defineCommand` (typed options, generated help, `src/app/commands/`
  discovery and dispatch) and one `kwiva make:<construct>` generator per
  factory (18 constructs). Boot now validates and applies the `mail` and
  `events` config sections through a single seam (`loadAppConfig`).

### Patch Changes

- 511f51f: `bootDevServer` now boots through the shared `@kwivajs/testing/boot` seam
  (ADR-0024); dev-only concerns (bundle build, dev assets, listen + SSE reload)
  stay in the CLI. Adds a `@kwivajs/testing` dependency; dev-server behavior is
  unchanged.
- 511f51f: R1: split the introspection module into `introspect/{standard,valibot,zod}`
  and group the remaining commands into domain folders. Public barrel unchanged.
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
- Updated dependencies [511f51f]
  - @kwivajs/data@0.2.0
  - @kwivajs/core@0.2.0
  - @kwivajs/http@0.2.0
  - @kwivajs/storage@0.1.0
  - @kwivajs/search@0.1.0
  - @kwivajs/mcp@0.1.0
  - @kwivajs/auth@0.2.0
  - @kwivajs/client@0.2.0
  - @kwivajs/events@0.2.0
  - @kwivajs/jobs@0.2.0
  - @kwivajs/mail@0.2.0
  - @kwivajs/ui@0.2.0
  - @kwivajs/testing@0.1.0

## 0.1.0

### Minor Changes

- 7560bf3: dev/build/test toolchain with route-tree codegen.

### Patch Changes

- 9c9a4b6: Resolve the client config import in the generated dev/build entry as
  `../config/client` (the entry lives in `src/.kwiva/`), so `src/config/client.ts`
  is actually bundled instead of failing to resolve.
- Updated dependencies [746a1ea]
- Updated dependencies [a76d6ec]
- Updated dependencies [711ad16]
- Updated dependencies [7560bf3]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [1935cf5]
- Updated dependencies [6404c55]
- Updated dependencies [6404c55]
- Updated dependencies [df47fd6]
- Updated dependencies [df47fd6]
- Updated dependencies [df47fd6]
- Updated dependencies [636e9be]
- Updated dependencies [939f7da]
- Updated dependencies [df47fd6]
- Updated dependencies [41a7bcb]
- Updated dependencies [711ad16]
- Updated dependencies [f6dd386]
- Updated dependencies [7560bf3]
  - @kwivajs/auth@0.1.0
  - @kwivajs/client@0.1.0
  - @kwivajs/core@0.1.1
  - @kwivajs/data@0.1.1
  - @kwivajs/http@0.1.0
  - @kwivajs/jobs@0.1.0
  - @kwivajs/ui@0.1.0

## 0.0.1

### Patch Changes

- Updated dependencies [eb99db8]
- Updated dependencies [5c60662]
  - @kwivajs/core@0.1.0
  - @kwivajs/data@0.1.0
  - @kwivajs/http@0.0.1
