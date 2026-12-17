# Kwiva deep improvement & refactor plan

Status: **v7 - complete draft** · Evidence: source code read directly (not the
docset) across all 20 packages plus the root tooling, gates, bench and examples.
All four read-only package audits are merged: service packages
(auth, events, jobs, mail, adapters) in Appendix B, foundation packages
(core, http, client, ui) in Appendix C, tooling packages (cli, testing, mcp) in
Appendix D, and data packages (data, search, storage, workflows) in Appendix E.
Appendix F integrates the Better Auth replacement plan from `auth.md`.
Owner decisions recorded: remove `@kwivajs/store-redis`; merge `@kwivajs/search`
into `@kwivajs/data`; merge `@kwivajs/mail-smtp` into `@kwivajs/mail`.
The appendices are the evidence layer; §5 is the execution order.

> **Implementation status (first batch, verified).** Completed:
> CLI `{--opt=}` empty-default P0 plus a source-tree output guard
> (`kwiva build`), left-associative `orWhere` folding, empty
> `whereIn`/`whereNotIn`, async Standard Schema validation across the HTTP
> input and WebSocket paths, canonical reverse status mapping, malformed-cookie
> tolerance, multi-value `Set-Cookie` staging, explicit middleware halt
> semantics, removal of the discarded `sourceOf` allocation, `"/"` prefix path
> normalization, injective tenant key encoding, the auth public-user/session
> projection and default login rate limit, and the package consolidations
> (`@kwivajs/search` → `@kwivajs/data`, `@kwivajs/mail-smtp` → `@kwivajs/mail`,
> `@kwivajs/store-redis` removed). Verified with `bun run typecheck`,
> `bun run test` (exit 0), `bun test test/functionality/` (29 pass),
> `bun run lint` (exit 0) and `bun run build` (17/17 packages).
> Remaining: the rest of the P0/P1 items in Appendices B–E and Phases 2–6.
>
> **Second batch.** Verified already fixed in the current tree (not re-applied):
> WebSocket upgrade/live handler run the HTTP config/request/context/auth
> scopes; unvalidated WS connections are refused with close 1008; permissions
> are checked at request time; thrown `Response`s pass through `onError`; mail
> template interpolation escapes by default, markdown is sanitized, and address
> formatting is RFC-safe. New fixes: SMTP `ignoreTLS` semantics replaced by
> `disableStartTls` + explicit `tls` options, one transporter per install, and
> an uninstaller that clears the active transport and closes the pool;
> `@kwivajs/auth-better-auth` fails closed without a secret (opt-in
> `allowDevSecret`) and no longer depends on `this` in `resolveAuthScope`.
> Tooling: the workspace runner now runs packages in a bounded parallel pool,
> and CI gained concurrency cancellation, timeouts and a Windows smoke job.
> Two agents working the same scope found several appendix items already
> fixed - confirm each finding against the source before acting on it.
>
> **Third batch.** Auto-REST is now scoped and authorized: anonymous requests
> get 401, tenant-scoped models require a tenant, model permissions are
> enforced, request bodies cannot set primary-key/system/tenant/unknown
> columns, PATCH cannot move a row, cross-tenant access is blocked and a
> missing DELETE is 404; auto-routes are in the manifest (`@kwivajs/data` 179
> pass, `@kwivajs/http` 86 pass). UI navigation fixes landed (83 pass). Further
> `@kwivajs/core` hardening: config module failures surface, cache/KV re-init
> disconnects the previous driver, and `KvView` no longer double-casts into
> `Kv` internals (124 pass).
>
> **Final batch (all package audits actioned).** Data: instance writes are
> transactional and bigint-safe, one PK resolver, tenant resolution covers
> relation FK columns, savepoint callbacks are isolated (`@kwivajs/data` 179
> pass). UI: named middleware resolved or rejected, halt semantics, real
> document redirect/404, identity-scoped cache, no `useSearch` loop (83 pass).
> HTTP: WS pipeline scopes, refused unvalidated connections, request-time
> permissions, thrown `Response` passthrough; `@kwivajs/http/shared` is a new
> browser-safe subpath so UI no longer imports the server barrel (bundle-split
> gate passes). Client/MCP verified fixed. Events, mail and workflows hardened
> (118 pass); jobs and pg-boss settlement, leasing and install lifecycle fixed
> (168 pass); testing harness shutdown/reset lifecycle fixed (23 pass).
>
> Verification: `bun run typecheck` (17 packages), `bun run test` (all
> packages), `bun run lint`, `bun run build` (17/17) and
> `bun test test/functionality/` (29 pass) all green; every example's
> typecheck and test pass.
>
> Deliberately deferred: cross-framework benchmarking and the remaining
> barrel tiers. Barrel curation started with the `@kwivajs/core/bun-native`
> subpath: the path helpers left the root barrel and 16 import sites migrated.
>
> **Fourth batch (engine and tooling).** TypeScript upgraded to 6.0.3 across
> every manifest. Elysia upgraded to `2.0.0-rc.7` with `@elysia/openapi`
> `2.0.0-rc.2`; the WS regression recorded in ADR-0136 is fixed by normalizing
> Elysia's upgrade headers to a `Headers` instance (Bun 1.4 rejects the
> null-prototype object) and by reading the validated upgrade context from
> `ws.data.context` as well as the legacy `ws.data.elysia.request` identity.
> `@kwivajs/http` passes 92 tests including all WebSocket integration cases.
> tsconfig de-duplication is done: `tsconfig.package.json` at the root carries
> the shared emit options with `${configDir}` placeholders, and each package
> config is a one-line `extends`.
>
> **Server limits** are implemented: `@kwivajs/http` owns a validated `server`
> config section with `development`/`production`/`test` presets,
> `hostname`, `maxRequestBodySize`, `idleTimeout`, `reusePort`, rate-limit
> defaults and `trustProxy`; limits flow into `Elysia.listen`/`Bun.serve`, the
> rate-limit middleware reads the configured defaults, and `ctx.ip` only
> trusts proxy headers when `trustProxy` is on (socket address otherwise).
> `kwiva dev` exposes `--host`, `--max-body`, `--idle-timeout` and
> `--reuse-port`; `startApp`/`bootDevServer`/`bootAppFromRoot` accept limit
> overrides. `bun run typecheck`, `bun run build` and every package test pass on
> TS 6 + Elysia RC.
>
> The Better Auth cutover in Appendix F is implemented: `@kwivajs/auth` is the
> sole owner of the engine, native auth runtime is removed, and the package
> surface is BA-backed.
>
> **Fifth batch (auth config ergonomics + shared helpers).** Auth config now
> puts options on providers (`emailPassword({ minPasswordLength: 8 })`,
> `oauth("github", { ... })`) with `plugins` kept for capabilities; `driver`
> and `baseURL` are removed (validation points at `BETTER_AUTH_URL` /
> `client.baseURL`); top-level `emailAndPassword`/`socialProviders` are
> removed; the remaining engine surface is split into typed sections
> (`user`, `account`, `verification`, `hooks`, `telemetry`, ...) with
> documented defaults in `resolveAuthDefaults()`, and unknown keys are
> rejected. Policy results gained `allow()`/`deny()`. `@kwivajs/core` gained
> generic helpers (`numeric`, `integer`, `clamp`, `toArray`, `pick`, `omit`,
> `first`, `isThenable`, `once`, duration builders and `sleep`) used across
> packages (duplicate `isRecord`/`toArray`/`isThenable` copies removed);
> `@kwivajs/http` re-exports the request-input helpers (`bool`, `numeric`,
> `integer`, `first`, `stringList`).

Scope reviewed: 50,586 non-test source lines across `packages/*/src`, the 13
functionality gates, root scripts, build pipeline, CI, bench harness and the
helpdesk reference app.

---

## 1. Verified baseline (what the plan must preserve)

| Fact                       | Value                                                                                                                                                 | Source                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Packages                   | 20 (`core`, `http`, `data`, `auth`, `events`, `jobs`, `mail`, `client`, `ui`, `cli`, `testing`, `storage`, `search`, `mcp`, `workflows` + 5 adapters) | `packages/*/package.json`                   |
| `@kwivajs/*` graph         | acyclic; `core` has zero internal deps; nothing depends on `cli`                                                                                      | `test/functionality/graph.test.ts`          |
| Engine seals               | enforced per engine                                                                                                                                   | `test/functionality/engine-imports.test.ts` |
| Folder convention          | 0 baseline violations                                                                                                                                 | `folder-convention.baseline.json`           |
| File budget (≤400)         | 0 files over                                                                                                                                          | `size-budget.baseline.json`                 |
| Function budget (≤80)      | 10 functions over                                                                                                                                     | `function-budget.baseline.json`             |
| Functionality gates        | 13 test files                                                                                                                                         | `test/functionality/`                       |
| Root barrel sizes          | core 272, auth 173, jobs 156, ui 153, http 130, cli 111, data 88                                                                                      | `barrel-surface.snapshot.json`              |
| `export *` statements      | 86 (43 in package root barrels)                                                                                                                       | source grep                                 |
| Explicit `any` (non-test)  | 162 in `data`, 1 in `workflows`, 1 in `client`                                                                                                        | source grep                                 |
| `as unknown as` (non-test) | 62                                                                                                                                                    | source grep                                 |
| Uncommitted working tree   | 231 changed entries; 132 files, +3,494/−1,903 tracked diff                                                                                            | `git status`                                |

The hard rules in `AGENTS.md` (engine seals, acyclic graph, `defineX` catalog,
frozen additive model IR) are non-negotiable and every workstream below is
subordinate to them.

---

## 2. Cross-cutting findings (verified)

### C-1 · Public API is an accident of `export *`

Every package root barrel re-exports whole domains (`export * from "./app"`,
`./context`, `./store`, …). The result is that `@kwivajs/core`'s root entry point
exposes 272 symbols, including runtime mechanics that no app should call:
`bunResolvePath`, `bunFileUrl`, `stashAuthScope`, `tenantKeyToken`,
`flushTransactionCommit`, `currentTransactionId`, `dd`, `dump`, `logger`,
`now`, `today`. `auth` exposes 173, `jobs` 156, `ui` 153, `http` 130.

Consequences:

- Every accidental export becomes a semver obligation for 1.x.
- Discoverability is poor: autocomplete on `@kwivajs/core` is a wall of names.
- The barrel snapshot gate (`barrel-surface.test.ts`) can only detect drift,
  not a bad decision, and it treats the giant set as the contract.
- Browser safety depends on developers knowing to use `@kwivajs/core/guards`
  instead of the root barrel; `browser-imports.test.ts` only checks `client`
  and `ui`, not `auth/src/client` or other browser-reachable code.

**Direction:** define three explicit tiers per package - _app-facing_,
_advanced (subpath)_, _internal (@internal, not exported)_ - stop using
`export *` in root barrels, enumerate exports, and split entry points by
domain. Shrink the snapshot deliberately before 1.0.

### C-2 · Per-request work is spread across 4–5 nested `AsyncLocalStorage` scopes

On one request the HTTP path nests: `provideConfig` → `runWithRequest` →
`runWithContext` (beforeHandle), then `runWithAfterResponse` → `provideConfig`
→ `runWithRequest` → `runWithContext` → optional `runWithAuth` (handler pass).
Each ALS `.run()` is real overhead, and the two passes repeat the same scopes.

**Direction:** one request-scope object carrying `{ app, request, config, auth,
afterResponse }`, entered once per request; read fields from it instead of
re-entering five ALS stores. This is the highest-leverage runtime change after
the correctness fixes.

### C-3 · The HTTP pipeline deliberately bypasses Elysia's compiled path

`packages/http/src/server/mount.ts:93-95` passes `detail` only, so Elysia never
validates or serializes; the Kwiva `beforeHandle` pipeline is authoritative.
This is a defensible single-contract choice but forfeits the engine's compiled
schema path and doubles the lifecycle work. It must be an explicit ADR decision
(keep Kwiva authoritative vs. hand schemas to Elysia), backed by a benchmark,
before 1.0.

### C-4 · Config loading hides real errors

`packages/core/src/config/loader.ts:36-47` catches **every** import error and
returns `undefined`, so a syntax error, a missing dependency, or a bad top-level
await in `src/config/*.ts` silently falls back to defaults. It also imports
sections sequentially.

**Direction:** only tolerate the "folder/file absent" case; rethrow everything
else with the section path. Parallelize imports.

### C-5 · Hand-rolled path utilities instead of Bun's native `node:path`

`packages/core/src/bun-native.ts` reimplements resolve/join/dirname/relative.
It is server-only code, and Bun ships `node:path` natively. Concrete defects:
`bunFileUrl` escapes only `#`/`?` (spaces and non-ASCII break URLs),
UNC roots are normalized away despite the comment claiming support,
`bunDirname("C:/x")` returns `C:"` not `"C:/"`.

**Direction:** keep a tiny `bun-native` for `Bun.file`/`Bun.write`/`Bun.Glob`
wrappers; delegate path math to `node:path` (`pathToFileURL` for URLs) or add
exhaustive tests for the hand-rolled version.

### C-6 · Build and workspace tooling is duplicated and sequential

- All 20 `packages/*/tsconfig.json` are byte-identical 14-line copies that
  include tests; `build.ts` compiles them and then deletes `**/*.test.*` from
  `dist`.
- `scripts/workspace.ts` runs package scripts sequentially and keeps going
  after failures; `bun run ci` then runs the whole `test` stage again.
- `build.ts` shells out to `bunx tsc` per package (20 tsc processes).
- CI (`ci.yml`) runs only `ubuntu-latest`; Windows-specific code exists
  (`verify-scaffold.ts` uses `taskkill`, path code has Windows branches) and is
  untested there.

**Direction:** one root `tsconfig.build.json` with tests excluded; parallel
workspace runner with dependency order; one test invocation; CI matrix
(ubuntu + windows smoke).

### C-7 · Benchmarks are Kwiva-only and saturated by the load client

`bench/run.ts` measures only Kwiva, on Windows, with bombardier at 64
connections. Ping lands around 19k–27k req/s with a ~2.3 s mean latency: that is
queueing, i.e. the client/host is the bottleneck, not a framework comparison.
There is no Hono/Elysia/H3 column and no memory metric.

**Direction:** either build a real cross-framework harness (same Bun, same
machine, same payloads, several concurrency levels, memory sampling) or
explicitly record in the v1 docs that cross-framework parity is unmeasured.
Never publish a parity claim from the current numbers.

### C-8 · Type-safety debt is concentrated in `@kwivajs/data`

162 of 164 explicit `any`s live in `data` (`query/`, `migrations/`, `model/`),
with 15 inert `eslint-disable @typescript-eslint/no-explicit-any` comments
in a repo that lints with oxlint. Five of the ten oversize functions are also
in `data` (`makeTableBuilder` 119, `persistSave` 91, `migrateGenerate` 87,
`compileIR` 85, `makeSchema` 81).

**Direction:** add a per-package `any` ratchet to the gates, replace `any` in
the query clause/action layer with generics or `unknown` + narrowing, and keep
the model IR additive.

---

## 3. Deep findings in `@kwivajs/core` and `@kwivajs/http`

### H-1 · Async Standard Schema validators are silently ignored (P0 correctness)

`packages/http/src/pipeline/input.ts:95` calls `standard.validate(value)`
without `await`. Standard Schema permits a Promise result. For an async schema
the result is a Promise, `"issues" in result` is false, and
`(result as { value }).value` is `undefined` - the request proceeds with
`undefined` input instead of validated data.

`after-handle.ts:44` and `core/src/standard-schema.ts:54` do await correctly, so
the same schema behaves differently depending on where it is used.

**Fix:** make `parsePart` async (or reject Promise results with a clear error),
propagate through `validateInput`, and add a test with an async schema.

### H-2 · Wasted allocation in the handler pass (P1 performance)

`packages/http/src/pipeline/before-handle.ts:219` calls `sourceOf(elysiaCtx)`
and then `void source`. `sourceOf` allocates an object and can allocate a
`new Request("http://localhost")`. All of it is discarded. Also `wrapHandler`
takes `app` and `_resolvers` and voids both.

**Fix:** delete the call and the unused parameters.

### H-3 · Per-request closure construction in `buildCtx` (P1 performance)

`packages/http/src/pipeline/context.ts:296-373` allocates nine closures per
request (`header`, `setHeaders`, `json`, `text`, `html`, `noContent`,
`redirect`, `stream`, `waitUntil`) plus a `Set`, a params object and the ctx
object. The closures capture `ctx` and the header WeakMap.

**Direction:** move stable helpers to a prototype or shared functions taking
`ctx`, attach only the ones a route actually uses, and benchmark before/after.
Also `clientIpOf` (line 376) trusts `x-forwarded-for`/`x-real-ip`
unconditionally - a spoofable rate-limit key and log field unless a trusted
proxy is configured.

### H-4 · `Set-Cookie` cannot be represented in the header bag (P1 correctness)

`headerBag` is `Map<string, string>`. Any second `Set-Cookie` (session +
CSRF, or two auth cookies) overwrites the first. `Headers` supports multiple
`Set-Cookie` values (`getSetCookie`).

**Fix:** `Map<string, string[]>` with append semantics for `set-cookie`, or a
dedicated cookie API (`ctx.cookie(...)`).

### H-5 · Malformed cookies throw in the request path (P1 correctness)

`parseCookies` calls `decodeURIComponent(value)` without a guard
(`context.ts:143`). A cookie containing `%` malformed encoding throws
`URIError`, surfacing as a 500. **Fix:** try/catch per value, keep the raw
value.

### H-6 · Middleware that never calls `next()` is documented as halting but does not

`runMiddleware` (`before-handle.ts:78-98`) returns `null` when `next()` was
never called, and the caller treats `null` as "continue", so the pipeline
proceeds. Either enforce "must return Response or call next" with a clear
error, or fix the comment. Define the semantics once and test it.

### H-2b · `OPTIONS` preflight route executes the real handler if CORS does not short-circuit

`mountPreflight` registers `wrapHandler(route, …)` as the OPTIONS handler
(`mount.ts:65-71`). `cors()` happens to return a 204 before the handler runs,
but any middleware flagged `preflight` that does not short-circuit would run
the GET/POST handler for OPTIONS. **Fix:** mount an explicit preflight
handler instead of the real one.

### H-7 · Controller definitions are mutated at boot

`bindRouteIds` writes `route.routeId`; `bootApp` rewrites
`route.middleware = …` and pushes expanded macros into `beforeHandle`/
`afterHandle` (`boot.ts:45-57`). Booting the same controller twice (tests,
multi-app processes) duplicates macro middleware. **Fix:** derive a fresh
route record per boot (or freeze the definition and keep a per-boot copy).

### H-8 · Path joining bug for `prefix: "/"`

`fullPathOf` (`builder.ts:65-70`) keeps the prefix `"/"` and then concatenates
`"/" + "/x"` → `"//x"`. Normalize the prefix once in `defineController`.

### H-9 · `createServer.start()` relies on a private Elysia field

`server.ts:46-53` reads `(elysia as unknown as { server?: … }).server?.port`
to discover the actual port (needed for `port: 0`). This is an engine-internal
cast in the sealed package - acceptable but fragile; isolate it in one adapter
function with a test for ephemeral ports.

### H-10 · Lifecycle and hooks are partly decorative

`registerPipeline`'s `onStop` hook is empty (`mount.ts:47-49`). The comment
claims request-log flushing and session release but nothing happens. Either
implement it or remove it.

### H-11 · Kernel composition is cast-heavy and has no service lifecycle

`core/src/app/kernel.ts`:

- `createAppContext<S>(config, {} as S, …)` then `Object.assign(appCtx.services, services)`.
- `factories[unit.name] = unit.unit as ServiceFactory` - discovery exports are
  untyped objects.
- `instantiateServices` silently skips anything without `.create`
  (`define-service.ts:69-81`), so a typo in a service file becomes a missing
  service at runtime, not an error.
- No async init/dispose per service; `kernel.dispose()` only runs explicit
  disposers in reverse.
- No cycle detection in service dependencies (they resolve lazily through the
  mutable bag, so cycles are only discovered at call time).

**Direction:** decide explicitly between (a) a documented explicit-composition
model with no container promises, or (b) a small typed registry with async
lifecycle and cycle detection. The current half-way state is the worst option.
Do not add decorators/reflection.

### H-12: Discovery is sequential and permissive

`discover.ts` imports 12 folders sequentially, each file sequentially, and
registers _every_ object/function export; owning packages filter later.
Startup cost grows with app size. **Direction:** bounded-parallel discovery,
and let each unit kind declare a predicate (`isController`, `isModel`, …)
instead of "everything is a unit until filtered". `mergeAdditive`
(`assemble.ts:29-53`) dedupes additive entries by a synthetic name
(`additive:0`), not by identity, so an additive unit that is also discovered is
registered twice.

### H-13 · Context and request placeholders

`core/src/context/context.ts:117-137` allocates a getter for a legacy
`response` field "no runtime reader" and a `crypto.randomUUID()` request id
when no header exists. `sourceOf` creates `new Request("http://localhost")`
when called without a request. These are small but they are per-request
allocations in the hot path.

---

## 4. Package register

Verified so far from direct inspection; the four running audits will extend
each row with file:line issues.

| Package     | Verified role / strength                                                                                                                                                                                            | Candidate work (from evidence)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Priority                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `core`      | Kernel, config, context, errors, store, model IR. Zero internal deps.                                                                                                                                               | Barrel curation (272 exports); config error handling; discovery parallelism; service lifecycle; hand-rolled path helpers; ALS collapse. **New: reverse status map mislabels 500s (`codeForStatus`), lossy tenant key escaping, store connections never disposed, services built against an empty bag, cache/kv config frozen at first use, `abort()` drops headers.** Appendix C.                                                                                                                                                                                                                                                                 | P0/P1                                |
| `http`      | Routing, controller, pipeline, WS, SSE, OpenAPI. Single error contract.                                                                                                                                             | Async schema bug; per-request closures; wasted `sourceOf`; Set-Cookie; cookie parse; ip trust; dual pipeline decision; preflight handler; route mutation on boot. **New: WS upgrade bypasses HTTP context/config/auth scopes and can open unvalidated connections; permission checker snapshotted at mount; thrown 404 Responses replaced; auto-REST missing from manifest; malformed JSON treated as no body.** Appendix C.                                                                                                                                                                                                                      | P0/P1                                |
| `data`      | Model IR + Kysely compiler + migrations + FTS. Single SQL home.                                                                                                                                                     | **P0: auto-REST is unscoped/unauthenticated and mass-assigns every column (a PATCH can change the PK and overwrite another row); `orWhere` folding changes boolean semantics after the first OR.** P1: non-transactional instance writes (bigint crashes `JSON.stringify` diffing), `prepareWrite` skipped on update, inconsistent PK resolution, tenant-scope silent bypasses, migration generation misses FKs/indexes/pivots, aggregate terminals invalid with `withCount`, read-then-write races, nested savepoint semantics, process-wide model/PGlite state, engine types in the public barrel, 162 `any`. 5 oversize functions. Appendix E. | P0/P1                                |
| `auth`      | Sessions, cookies, policies, gates, identity flows.                                                                                                                                                                 | **P0: login/register/session responses return the stored password hash and raw session record; shipped controller disables login rate limiting by default.** Plus timing leak, cookie lifetime/Secure gaps, no CSRF, `apiTokenAuth` skips auth scope, reset-token burn-before-write, global policy registry. Appendix B.                                                                                                                                                                                                                                                                                                                          | P0                                   |
| `events`    | Bus, listeners, subscribers, outbox bridge.                                                                                                                                                                         | Listener cleanup handles dropped; one failing pattern handler aborts delivery; queue driver fire-and-forget; four process-wide singletons. Appendix B.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | P1                                   |
| `jobs`      | Jobs, queues, scheduler, batch/chain/outbox.                                                                                                                                                                        | Poison-record loop; attempt double-count; no claim/lease across workers; durable ack/fail unawaited; retry loses record; scheduler lock leak; batch settlement leak; unique-key typing/namespacing. Appendix B.                                                                                                                                                                                                                                                                                                                                                                                                                                   | P1                                   |
| `mail`      | Mailables, templates, transports.                                                                                                                                                                                   | `queue()` delivers immediately; `later()` is an in-process timer; markdown/string templates are an HTML-injection surface; address formatting not RFC-safe; config transport selection disconnected. Appendix B.                                                                                                                                                                                                                                                                                                                                                                                                                                  | P1                                   |
| `client`    | Eden typed client + TanStack hooks.                                                                                                                                                                                 | 3 oversize functions (`useForm` 120, `createTransport` 90, `useWsSubscription` 83). **New: path params not encoded in the treaty path (path/query injection); failed token refresh discards the original 401; 500s mislabeled; treaty typed as `any` behind casts; server query client is a fresh instance per call; WS socket registry leaks.** Appendix C.                                                                                                                                                                                                                                                                                      | P1                                   |
| `ui`        | Pages, layouts, navigation, SSR, islands.                                                                                                                                                                           | Two route matchers (UI vs Elysia) can diverge; only the UI one is gated. **New: named page middleware silently skipped (auth bypass); route cache not scoped by user identity; `useSearch` can loop forever; direct hydration of an unmatched URL throws; UI middleware loses staged headers and has no halt semantics; two renderers with different contract coverage.** Appendix C.                                                                                                                                                                                                                                                             | P0/P1                                |
| `cli`       | `kwiva` binary, dev/build, generators, scaffold.                                                                                                                                                                    | **P0: `{--opt=}` parses as an empty-string default, so plain `kwiva build` writes to `./client` and `kwiva build --out src` recursively deletes the app's `src`; `queue:work`/`workflows:work` are broken. `kwiva migrate` fails on the scaffolded app.** Plus dev supervisor ignores child exit, `queue:work` returns after 25 ms, `kwiva test` calls `process.exit`, `RunOptions.root` not threaded. Appendix D.                                                                                                                                                                                                                                | P0/P1                                |
| `testing`   | In-process boot seam and HTTP helpers.                                                                                                                                                                              | Used at runtime by the helpdesk example while declared a devDependency. **`withApp` teardown bypasses `shutdown()`/kernel disposal, can poison the harness permanently, and leaks config-section singletons; `bootAppFromRoot` has no partial-failure cleanup; unbounded `modelsByRoot`.** Appendix D.                                                                                                                                                                                                                                                                                                                                            | P1                                   |
| `storage`   | Disk abstraction over files-sdk.                                                                                                                                                                                    | v0.1.0. Adapter-returned keys are only safety-checked, not tenant-contains-checked (`disk.ts:118-126`); `Disk` records upload bodies by default (unbounded memory); `DiskLike` surface duplicated across four implementations; config fields unvalidated. Appendix E.                                                                                                                                                                                                                                                                                                                                                                             | P1/P2                                |
| `search`    | 51-line re-export shim over `data`.                                                                                                                                                                                 | **Owner decision: merge into `@kwivajs/data` and delete the package.** The implementation already lives in `packages/data/src/search/`; rewire cli/testing/helpdesk imports, move the identity test, update lockfile/barrel/package map. `@kwivajs/core` was only a test dep. Appendix E.                                                                                                                                                                                                                                                                                                                                                         | P2 (done with Phase 0 consolidation) |
| `mcp`       | MCP tools, stdio server.                                                                                                                                                                                            | v0.1.0. **`bindName` not idempotent (second freeze throws); HTTP auth is advisory (no session/bearer verification) and the raw engine handler is exported; `enabled: false` still mounts; `ToolProvider.invoke` bypasses the execution envelope.** Appendix D.                                                                                                                                                                                                                                                                                                                                                                                    | P1                                   |
| `workflows` | Durable workflows over OpenWorkflow.                                                                                                                                                                                | Newest package (ADR-0140). Process-wide runtime/client/worker singletons leak and collide; engine-shape casts live outside `engine/`; memory backend diverges from the real backend (pagination/filters/retry/rerun); invalid config silently dropped; `WorkerHandle` exposes the raw engine worker. Appendix E.                                                                                                                                                                                                                                                                                                                                  | P1                                   |
| adapters    | `mail-resend`, `jobs-pg-boss` remain. **`store-redis` is removed; `mail-smtp` is merged into `@kwivajs/mail`** (owner decisions). `auth-better-auth` is absorbed into `@kwivajs/auth` per Appendix F (if accepted). | `mail-resend` installer/transport cleanup; pg-boss sync enqueue can silently lose jobs. Appendix B (SMTP findings move to `mail`; store-redis evidence is historical).                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | P1/P2                                |

---

## 5. Workstreams, sequencing and acceptance

### Phase 0 — Baseline (must happen first)

1. Land or explicitly record the uncommitted tree.
2. `bun run ci` green; save the result.
3. Re-run `bun run bench` 5× and record ranges.
4. Freeze the API snapshot and function/`any` baselines as the ratchet.
5. In a separate commit after the baseline is captured, apply the owner's
   package-consolidation decisions:
   - **Remove `packages/store-redis`.** Update the lockfile, remove the
     `ioredis` engine-allowlist entry, the barrel snapshot entry and the package
     map section. Any Redis needs go through `@kwivajs/core`'s store drivers.
   - **Merge `@kwivajs/search` into `@kwivajs/data`.** The implementation already
     lives in `packages/data/src/search/`; delete the shim package, rewire
     `@kwivajs/cli` (`commands/platform.ts:31`), `@kwivajs/testing`
     (`boot/config-sections.ts:21`) and the helpdesk example from
     `@kwivajs/search` to `@kwivajs/data`, and update the package map/feature
     catalog. The shim's identity test moves to `data`.
   - **Merge `@kwivajs/mail-smtp` into `@kwivajs/mail`.** Move the Nodemailer
     transport under `packages/mail/src/transports/`, move `nodemailer` and
     `@types/nodemailer` to `@kwivajs/mail`'s manifest, change the engine allowlist
     owner to `packages/mail`, update `mail.transport` config/docs, delete the
     package and update the lockfile/barrel snapshot/package map.
     Do not leave stale engine-allowlist entries or workspace references behind.

Exit: a reproducible commit + green gate + recorded benchmark baseline.

### Phase 1 — Correctness and security (P0)

- H-1 async schema validation.
- H-4 `Set-Cookie`.
- H-5 cookie decoding.
- H-6 middleware semantics.
- H-2b preflight handler.
- Proxy trust (`clientIpOf`) and rate-limit bucket eviction (unbounded Map).
- Config import errors (C-4).
- **Auth P0s (Appendix B) - only if the Better Auth cutover is post-v1:**
  stop serializing the stored password hash and raw session record from
  login/register/session endpoints; restore the documented default login rate
  limit in the shipped controller. If the cutover lands before v1, these native
  paths are deleted instead (Appendix F).
- **Conditional security P0s (Appendix C):** WebSocket upgrade must run through
  the same context/config/request/auth scopes as HTTP, and the unvalidated
  connection fallback must be removed; named page middleware must resolve or
  fail loudly (today it is silently skipped); the client must encode path
  params; the UI route cache must be scoped to the current identity.
- Reverse status mapping (`codeForStatus(500)` → `SEARCH_NOT_CONFIGURED`).
- **CLI P0 (Appendix D):** `{--opt=}` must not become an empty-string default -
  today `kwiva build --out src` deletes the app's `src`, plain `kwiva build`
  writes to `./client`, and `queue:work`/`workflows:work` are broken;
  `kwiva migrate` must work on the scaffolded app.
- **Data P0s (Appendix E):** auto-REST must be scoped, authorized and
  mass-assignment-safe (today a PATCH can change the primary key and overwrite
  another row, and there is no tenant scope); `orWhere` folding must preserve
  left-associative boolean semantics.

Exit: regression test per fix; no behavior change outside the fix.

### Phase 2 — HTTP hot path (P1, benchmark-gated)

- Remove wasted `sourceOf` (H-2).
- Collapse ALS scopes (C-2).
- Lazy/prototype ctx helpers (H-3).
- Decide the Elysia dual-pipeline question with an ADR + benchmark (C-3).
- Keep only changes that are neutral-or-better over 5 runs.

Exit: recorded before/after ranges; no semantic change.

### Phase 3 — Public API and kernel coherence (P1)

- Tiered barrels and subpath policy (C-1); regenerate snapshot and API reference.
- `defineApp` unit seams get real types.
- DI model decision (explicit composition vs typed registry) + ADR.
- Kernel service lifecycle and cycle detection if (b) is chosen.
- Config section typing via declaration merging or a registry.

Exit: documented API standard; no internal symbol in a root barrel without
`@internal`; examples still typecheck.

### Phase 4 — Data layer (P0/P1)

After the two P0s in Phase 1:

- Transaction boundary for instance writes and read-then-write operations
  (`persist`, `firstOrCreate`/`updateOrCreate`, `upsert`); bigint-aware dirty
  diffing; `prepareWrite` on update; reject `undefined` diffs.
- One PK resolver (`pkFieldOf`) used by reads, writes, relations and DDL;
  `ensureImplicitPk` honours `options.primaryKey`.
- Tenant scope derived from model row/context, not an optional state field;
  fail closed when a tenant model is queried without a tenant; pass tenant
  into lazy loads; fix `tenantField` field/column resolution.
- One relation-descriptor module for eager loads, `has/whereHas/withCount` and
  pivot/through reads; apply global scopes and soft deletes uniformly; use
  `exists`/`not exists`.
- Complete model→migration generation: FKs, indexes, pivots, search drift,
  full index/check comparison, timestamped file names, escaped literals.
- Aggregate terminals reset `withCounts`/selects/order/limit; `value()` keeps
  its limit; empty `whereIn` handled.
- Stop exporting `PGlite`/`Kysely` types from the public barrel; type the
  public entry points structurally.
- Move model registry / PGlite handle / enum config / query listener off
  process globals or make them per-instance.
- `any` ratchet in the gate; remove inert eslint comments; split the five
  data-layer oversize functions.

Exit: `any` count strictly decreasing with a committed baseline; function
budget baseline shrinks; migration integration tests on PGLite and Postgres;
regression tests for bigint save, empty `whereIn`, OR chains,
`withCount().count()`, custom PK, object defaults and tenant resolution.

### Phase 5 — Service and runtime hardening (P1)

Package-level P1s from Appendices B–E that are not already in Phase 1–4:

- **auth (only if native auth survives to v1; superseded by Appendix F if the
  BA cutover lands first):** derive cookie `Max-Age` from `expiresAt`, preserve
  remember on refresh, harden cookie defaults, add CSRF, fix `apiTokenAuth`
  scope, consume reset tokens after the write, unify token subjects, make the
  policy registry runtime-owned, dummy-hash the login miss path.
- **auth-better-auth:** fail closed on the missing secret; type the definition.
- **events:** retain and call attach cleanups; isolate pattern-handler
  failures; supervise the queue driver; consolidate the singletons.
- **jobs:** one `settle(record, outcome)` path that always acks/fails, settles
  unique keys and awaits durable operations; fix attempt accounting, retry
  ordering, scheduler locks and batch settlement; keyring in the encrypted
  envelope; replace or KAT-test the hand-rolled AES-GCM.
- **jobs-pg-boss:** observable enqueue failures, awaited settlement,
  send-before-delete retry, all-or-nothing leasing, start/restore in the
  installer, wire `lease()` into the worker.
- **mail + remaining adapters:** back `queue()`/`later()` with `@kwivajs/jobs`;
  escape template interpolation and sanitize markdown; RFC-safe addresses;
  wire config transport selection; `mail-resend` disposer and provider-error
  detail. The SMTP transport moves into `mail` (Phase 0), so fix its TLS
  option semantics, single-transporter construction and disposer/pool cleanup
  there. `store-redis` work is dropped with the package; only its deletion
  remains (Phase 0).
- **storage:** tenant-contains-check every adapter-returned key; one
  `DiskLike` base; default `record` off; validate config.
- **workflows:** runtime value object instead of module singletons; adapt
  engine shapes inside `engine/`; faithful memory backend or documented
  limits; strict config validation.
- **mcp:** idempotent `bindName`; require a scope resolver and auth middleware
  when `auth !== "none"`; honour `enabled: false`; remove the raw handler export;
  remove/guard `ToolProvider.invoke`.
- **testing:** `withApp` uses `boot.shutdown()`; reset harness state in an
  inner `finally`; dispose config-section singletons; partial-failure cleanup
  in `bootAppFromRoot`; bounded `modelsByRoot`.

Exit: no known P1 in an appendix without either a fix or an explicit accepted
entry in the deferred list.

### Phase 6 — Tooling and DX (P1)

- Single build tsconfig, tests excluded.
- Parallel workspace runner.
- CI matrix (ubuntu + windows smoke).
- Example dependency correctness (testing at runtime).
- Cross-framework bench harness or an explicit "unmeasured" record (C-7).
- Scaffold/generator fixes from Appendix D (root threading, dev supervisor,
  `kwiva test` exit channel, error contract, generated filenames/import paths).
- Repo-wide dedupe: one Standard Schema reader, one path normalizer, one route
  matcher, one page renderer, one `issuesToFields`.
- Reconcile the stale readiness docs: package count (19 → 20 with
  `@kwivajs/workflows`), `defineX` count (23 → 24), functionality gates (12 → 13),
  and the pre-Phase-3 statuses still written in `03`/`05`.

Exit: `bun run ci` faster; CI catches Windows regressions; no unsupported perf
claims.

### Phase 7 — v1 release gate

- Scorecard re-rated with fresh evidence.
- Changesets per package; version decision.
- Migration guide and deferred scope published.
- No known P0 open.

---

## 6. Explicit non-goals

- No decorators, reflection metadata, or Nest-style module graph.
- No multi-runtime portability layer; Bun stays the primary target.
- No second SQL construction system; Kysely remains the compiler.
- No framework-parity feature chase; capabilities are adopted only with a
  Kwiva-specific justification.
- No rewrite of the model IR; additive changes only.

## 7. Open questions for the owner

1. Is the target a 1.0 release now, or a hardening cycle first? (Changes whether the uncommitted tree is a blocker.)
2. Does the Better Auth cutover (Appendix F) land before or after v1? This decides whether the native-auth P0/P1 items are fixed or deleted.
3. Do you want a real cross-framework benchmark, or an explicit "not measured" stance for v1?
4. Which remaining adapter packages (`mail-resend`, `jobs-pg-boss`) are v1-supported vs. preview?
5. For DI: explicit composition only, or a typed registry with lifecycle?

---

## Appendix A · Oversize functions to split

| Lines | Function                                                              |
| ----: | --------------------------------------------------------------------- |
|   120 | `packages/client/src/hooks/use-form.ts::useForm`                      |
|   119 | `packages/data/src/migrations/ddl/table-builder.ts::makeTableBuilder` |
|    91 | `packages/data/src/model/instance/persist.ts::persistSave`            |
|    90 | `packages/client/src/hooks/connection.ts::createTransport`            |
|    87 | `packages/data/src/migrations/generate.ts::migrateGenerate`           |
|    85 | `packages/data/src/model/compile-ir.ts::compileIR`                    |
|    83 | `packages/client/src/hooks/use-ws.ts::useWsSubscription`              |
|    83 | `packages/jobs/src/schedule/scheduler.ts::startScheduler`             |
|    83 | `packages/jobs/src/worker/worker.ts::processRecord`                   |
|    81 | `packages/data/src/migrations/runner.ts::makeSchema`                  |

---

## Appendix B · Service-package audit digest (auth, events, jobs, mail, adapters)

Full audit read every non-test source file in the nine packages. This digest
keeps the P0/P1 items; the full report is in the audit session
`ses_dab2a92deffe00jAH8jnwJVFXW` if it needs to be recovered.

> Update: `@kwivajs/store-redis` is removed by owner decision; its section below
> is historical evidence only. `@kwivajs/mail-smtp` is merged into
> `@kwivajs/mail`, so its findings move with the transport into the `mail`
> package (the TLS/disposer work still applies, just at the new home).

### `@kwivajs/auth` (P0)

- **P0 · Secret leakage in responses.** `login` returns the whole user record,
  including `user.password` (the scrypt hash), plus the raw session id in the
  body: `controller/routes/login.ts:64-68`, `register.ts:57-61`,
  `controller/session-controller.ts:26`. `RegisterInput` tells apps to store the
  hash in `user.password` (`config/auth-config.ts:118-122`).
  → Add a framework-owned `publicUser()` projection and use it everywhere.
- **P1 · Login rate limit silently off.** `controller/identity.ts:87-88` maps an
  unset config to `null`; `login/login.ts:137` treats `null` as disabled, so
  `DEFAULT_LOGIN_RATE_LIMIT` never applies through the shipped controller.
- **P1 · User-enumeration timing.** Unknown user returns before scrypt
  (`login/login.ts:150-156`); verify a dummy hash on the miss path.
- **P1 · Session/cookie lifetime mismatch.** `Max-Age` uses the default lifetime
  instead of `expiresAt` (`session/manager.ts:150-161`); `refreshSession`
  ignores `remember` (`:120-136`). Default cookies are `secure: false`
  (`session/cookies.ts:20-36`); no `sameSite: none ⇒ secure` check.
- **P1 · No CSRF protection** for cookie-authenticated POSTs (only SameSite=Lax).
- **P1 · `apiTokenAuth` does not establish the ambient auth scope**
  (`identity/api-tokens.ts:99-102`), so ambient `can()`/`authorize()` deny.
- **P1 · Password reset consumes the token before updating the password**
  (`identity/password-reset.ts:102-109`); a DB error burns the link.
- **P1 · Token subject mismatch**: signed over `user.email ?? user.id`, resolved
  via `findUser(sub)` / `findUserById` inconsistently (`magic-link.ts:57-65`,
  `password-reset.ts:88-106`).
- **P1 · Multi-app isolation is claimed but not delivered**: runtime installs
  into a process-global policy registry and `dispose()` clears it
  (`runtime.ts:98-106`); route-level permission checks read the default
  registry while `ctx.can` reads the request registry.
- Further P2s: OAuth `id_token` unverified, OAuth state replayable, TOTP replay
  window, no fetch timeouts, per-request config revalidation/registry rebuild,
  non-atomic `rotateSession`, process-wide default stores/limiters, stale
  client hooks, scrypt-only hashes.

### `@kwivajs/events` (P1)

- Attach cleanup handles are dropped (`bus/install.ts:87`), so re-installing the
  bus leaves old listeners attached forever.
- One failing pattern handler aborts the whole emission and skips the event's
  own subscribers (`bus/define-event-bus.ts:265-271`, `bus/ops.ts:41-45`).
- Queue-driver delivery is `void driver(...)` (`listener/define-listener.ts:134-143`):
  unhandled rejection and silent listener loss.
- Four process-wide singletons (bus, queue driver, config, transaction hook).
- Also: duplicate catalog names overwrite, `emitUntil` broken for queued events,
  per-emit middleware rebuild/re-sort/regex compile, non-atomic deferred flush,
  global monkey-patching fakes.

### `@kwivajs/jobs` (P1)

- **Poison record**: `processRecord` has no catch around `executeWithRetry`
  (`worker/worker.ts:169-251`); a control-flow throw leaves the record
  unacked/unfailed and it is selected forever.
- **Attempt double-count**: `record.attempts + outcome.attempts` where the
  outcome is already absolute (`worker.ts:184`, `run-attempt.ts:126`).
- **No cross-worker claim/lease**: `pollOnce` only dedupes its own `inFlight`
  (`worker.ts:253-281`) although the durable engine exposes `lease()`.
- **Durable settlement ignored**: sync `ack`/`fail` return `void`
  (`queue/engine.ts:49-51`); pg-boss implementations settle asynchronously and
  rejections are unobserved.
- **Retry loses work**: `failed/retry.ts:22-36` removes before dispatch and can
  re-encrypt an encrypted envelope.
- **Scheduler lock leak** (`schedule/scheduler.ts:95-123`): no `finally`.
- **Batch settlement leak** (`job/orchestration/batch.ts:82-116,159-178`):
  pending never decremented on unexpected errors; records never deleted.
- **Unique-job typing/namespace**: key callback gets `unknown`
  (`job/definition.ts:111-117`), and the key is not namespaced by job identity
  (`job/dispatch.ts:82-85`).
- Hand-rolled AES-GCM (`queue/aes-gcm.ts`) is a high-risk primitive to own; no
  key id/rotation in the envelope.

### `@kwivajs/jobs-pg-boss` (P1)

- Sync `enqueue` fires `persist()` without awaiting (`mirror.ts:320-331`); a
  failed `boss.send` leaves the mirror claiming the job exists, and the worker
  later cancels it → silent job loss. `send === null` also just deletes.
- `settleSync` uses `void action(...)` and races the write (`mirror.ts:127-140`).
- `retry()` is delete-then-send (`mirror.ts:261-277`) → crash loses the job.
- Partial leasing: on a malformed envelope earlier jobs stay locked with no
  mirror entry (`mirror.ts:210-237`).
- `installPgBossQueue` never starts the engine and its disposer resets to a
  fresh memory queue instead of restoring the previous (`index.ts:22-31`).

### `@kwivajs/mail` + SMTP/Resend (P1)

- `queue()` sends immediately (`mail/define-mail.ts:34-42`); `later()` is an
  uncancellable in-process `setTimeout` (`mail/deliver.ts:36-51`). Wire both to
  `@kwivajs/jobs`.
- HTML injection: markdown/string interpolation is unescaped before `marked`
  (`templates/markdown.ts:9-18`, `templates/string.ts:24-35`), and
  `mailPanel` injects raw content (`templates/components.ts:20-27`).
- `formatAddress` does not quote display names or strip CR/LF
  (`transports/types.ts:58-62`) → corrupted recipients/header injection.
- SMTP `ignoreTLS` is documented as cert relaxation but disables STARTTLS
  (`mail-smtp/src/index.ts:28-29,49-51`); install creates two transporters;
  disposers leave the active transport and its pool behind.
- Config-based transport selection exists but is never used
  (`transports/registry.ts:37-43` vs `transports/transports.ts:25-33`).

### `@kwivajs/store-redis` (P1)

- `purpose` is ignored, so cache and KV share one keyspace and `clear()`
  cross-wipes them (`src/store.ts:133-136`; core passes purpose at
  `core/src/store/driver.ts:16-19`).
- The store section's resolved `url`/`env` is ignored; `createClient` re-reads
  `process.env.REDIS_URL` (`src/store.ts:38-41`).
- Each `createStore` leaks a new ioredis client; uninstall never disconnects.
- `get()` is a `GET`+`PTTL` race (`src/store.ts:76-82`); use a pipeline/Lua.

### `@kwivajs/auth-better-auth` (P1)

- The production-secret guard depends on `NODE_ENV` (`server/provider.ts:17-26`);
  without it a public fallback secret is used. Fail closed instead.
- Cast-heavy adaptation (`as BetterAuthOptions`, `as User`) hides shape drift.
- `resolveAuthScope` breaks if destructured (`provider.ts:102`); definition
  options are untyped pass-through `unknown`.

### Cross-cutting themes from this audit

1. Ambient module singletons dominate in auth/events/jobs/mail/store-redis;
   `dispose()` often resets rather than restores.
2. Serialization boundaries leak internals (the password hash is the worst).
3. Fire-and-forget settlement recurs in jobs, pg-boss, events and listeners;
   there is no single supervision policy.
4. Config validators are inconsistent (`assert` vs return) and direct
   `process.env` reads bypass the `EnvRefs` convention.
5. Type escapes cluster at erased generic boundaries (`AnyJob`, `Policy<never>`,
   `BusEvent`, Better Auth `User`).

---

## Appendix C · Foundation-package audit digest (core, http, client, ui)

Full audit read every non-test source file in the four packages. Engine seals
and the package graph are clean for these packages. No unconditional P0; the
items marked _security_ are conditional P0s that must be closed before v1.

### `@kwivajs/core`

- **Reverse status map is ambiguous.** `codeForStatus(500)` returns
  `SEARCH_NOT_CONFIGURED` because four codes map to 500 and the first
  insertion-order match wins (`src/errors/http.ts:8-25,33-38`). The client uses
  it for every plain 500 body (`packages/client/src/client.ts:142-162`).
  → Make code↔status bijective for canonical codes; test the round trip.
- **Lossy tenant key escaping.** `tenantKeyToken` maps `:`, whitespace and both
  slashes to `.` (`src/context/tenant-als.ts:32-39`), so tenant `ac:me` and
  `ac.me` collide in cache/KV keys despite the "structurally unreachable"
  claim. → reversible encoding + id validation.
- **Store connections have no lifecycle owner.** `KeyvStore` opens sqlite/redis/
  postgres in its constructor (`src/store/keyv-adapter.ts:21-30`); `disconnect()`
  is never called and re-init replaces the singleton
  (`src/cache/cache.ts:301-305`, `src/kv/kv.ts:139-143`). A failed `create()`
  also leaves a permanently rejected `ready` promise.
- **Services are created against an empty bag.** `createKernel` passes `{} as S`
  and assigns afterwards (`src/app/kernel.ts:71-92`); construction-time reads of
  `context.services.Other` are `undefined` and ordering is discovery order.
- **Encapsulation break:** `KvView` casts through `unknown` to reach its parent's
  private config (`src/kv/kv.ts:115-125`).
- **Config freezes at first use:** `getCache()`/`getKv()` before the host applies
  config leaves the process on the memory driver forever
  (`src/cache/cache.ts:298-311`, `src/kv/kv.ts:136-149`).
- **`abort()` drops headers** (`src/helpers/abort.ts:19-27`).
- P2s: logger allocates an evlog logger per call and has no `debug` method;
  additive dedupe is dead code; `defineConfig` does not validate; env coercion
  JSON-parses arbitrary strings; acronym env keys (`BASE_U_R_L`); path helpers
  don't match their docs; store encoding loses nested `undefined` and can
  rewrite `__proto__`; collection metadata is a WeakMap keyed by the items
  array; pagination `perPage=0`; transaction callbacks fire-and-forget;
  `auth()` collapses the tri-state; `tap` doesn't await; `afterResponse` O(n²)
  drain; discovery misses `.test.tsx`/`.spec.ts` and imports serially.

### `@kwivajs/http`

- **Middleware halt semantics.** `runMiddleware` returns `null` when `next()`
  was never called, and the caller treats `null` as continue
  (`src/pipeline/before-handle.ts:83-96,120-123`). → explicit
  `CONTINUE | HALT | Response`.
- **Async Standard Schema.** Three sync assumptions:
  `pipeline/input.ts:95-103`, `controller/contract-input.ts:45-55`,
  `pipeline/after-handle.ts:44-47`. Core already has the async-correct
  `validateStandard` (`core/src/standard-schema.ts:54-72`). Non-Standard
  schemas also fail per request (500) instead of at mount.
- **Spoofable client IP.** `clientIpOf` trusts `x-forwarded-for`/`x-real-ip`
  unconditionally (`pipeline/context.ts:375-381`) → trivially bypassed rate
  limits. Need a trusted-proxy setting.
- **WebSocket upgrade is a parallel, weaker pipeline.** `compileWsBeforeHandle`
  (`websocket/upgrade.ts:85-125`) omits `runWithContext`, `provideConfig`,
  `runWithRequest` and auth-scope re-entry. Worse, `openConnection` has a
  defensive fallback that opens an unvalidated connection without middleware or
  hooks (`websocket/connection.ts:148-166`) - _security_.
- **Permission checker snapshotted at mount.** `compilePass` captures
  `app.permissions !== undefined` (`before-handle.ts:68-69`); installing auth
  after mounting silently disables `permission` routes.
- **Unbounded rate-limit buckets** (`middleware/rate-limit.ts:25,32-41`).
- **Single-value header bag** breaks multiple `Set-Cookie`
  (`pipeline/context.ts:67-77,321-327`); CSRF also lacks `Secure`, uses a
  non-constant-time compare, and has a prefix-exemption bug
  (`middleware/csrf.ts:26-33,59-69`).
- **Thrown 404 `Response` is replaced** by the global `onError`
  (`server/mount.ts:36-42`).
- **Malformed JSON becomes "no body"** (`pipeline/input.ts:106-119`) instead of
  a 400.
- **Auto-REST routes are not in the manifest** (`server/boot.ts:62-69`), so
  OpenAPI/URL generation cannot see them; the raw handler is duplicated.
- P2s: `bootApp` not idempotent (macro duplication); malformed cookies can 500;
  CSRF header lookup is case-sensitive against a lowercased record; `waitUntil`
  can hang shutdown; `{...base}` defeats core's lazy `Response` placeholder;
  stream backpressure/error handling; unbounded WS registries; `HttpMethod`
  excludes HEAD/OPTIONS; duplicated `issuesToFields`.

### `@kwivajs/client`

- **Path params are not encoded** in `substitutePath` (`src/route-codec.ts:62-83`)
  while `buildRouteUrl` does encode (`:86-101`) → path traversal/query
  injection; splats never substituted; leftovers silently dropped.
- **Failed token refresh discards the original 401** (`src/auth/token-refresh.ts:57`)
  despite the header contract; a rejected `refresh()` propagates.
- **500s mislabeled** via core's reverse map (`src/client.ts:142-162`).
- **Treaty is `any` behind casts** (`src/client.ts:58,94-99`), and the node walk
  is unguarded (`:206-208`) → `Cannot read properties of undefined` on drift.
- P2s: server query client is a fresh instance per call, so SSR prefetch/
  invalidate silently do nothing (`src/hooks/query-client.ts:32-42`); module
  singletons prevent per-request config; WS socket registry leaks; `useWs`
  JSON.stringify keys and stale data; `useForm` rethrows 422 without fields;
  optimistic rollback ordering; `useUpload` overrides `mapVariables`; lossy
  query/FormData cache keys; `onError` misses network/route errors;
  `initClient` requires `baseUrl` with an in-process instance; persistence
  restore is a stub.

### `@kwivajs/ui`

- **Named page middleware is silently skipped** (`src/render/route.ts:62-68`):
  `if (typeof ref === "string") continue;` - _security_ for `middleware: ["auth"]`.
- **UI middleware has no halt semantics and drops staged headers**
  (`route.ts:69-74,260-261`) unlike HTTP's `applyHeaders`.
- **Redirect/notFound from a page load returns JSON without `Location` on
  document requests** (`route.ts:145-158,265-278`; `render/route-envelope.ts:42-61`),
  while `renderPage` does it correctly.
- **Direct hydration of an unmatched URL throws** (`navigation/hydration.ts:97-111,307-313`;
  `navigation/navigation.ts:187-201`) although the server renders a 404.
- **`ensureModules` turns a local 404 boundary into a full reload**
  (`navigation/visit.ts:225-231,273-281`).
- **Route cache is not identity-scoped** (`navigation/cache.ts:15-16,40-42`,
  read at `visit.ts:190-199`; `invalidateRoute` is never called at runtime) -
  _privacy_: pages from a previous user can render after login/logout.
- **`useSearch` can loop forever** (`navigation/hooks.ts:63-91`): `value.search ?? {}`
  creates a new object every render and drives an effect that sets state.
- **`publish` focuses/announces before React commits** (`visit.ts:88-106`;
  `navigation/a11y.ts:40-44`).
- **`renderPage` ignores most of the page contract** (`render/renderer.ts:159-218`):
  no middleware, beforeLoad, search validation, boundaries or staleTime.
- Render errors are swallowed before the boundary can act
  (`render/route.ts:106-117`); `isNavigating` never returns to false
  (`hooks.ts:178-184`).
- P2s: circular `stream.ts`↔`renderer.ts`; streaming backpressure/error path;
  O(n²) tree build and structural-conflict under-validation; two matchers;
  phantom root layout; `applyHead` never removes tags; layout ordering;
  JSON-LD serialization; asset allowlist accepts `//evil`; island bookkeeping;
  partial `definePage` validation; search parsing loses repeated keys and
  issues; seed/search inconsistency; commit path assumes browser and drops the
  server session; stale closures in the navigated tree; route-cache
  invalidation race and unbounded growth; `Link` unresolved templates and
  global prefetcher; scroll restoration; two envelope shapes; no-op boundary
  resets.

### Cross-package duplication surfaced by this audit

- Three local Standard-Schema readers in `http` beside core's canonical one.
- Two route matchers in `ui` (`matchPath` vs `matchPattern`).
- Two page renderers in `ui` (`renderRoute` vs `renderPage`).
- Two `prefetchRoute` exports (`client` and `ui`) with different semantics.
- `error()` returns a `KwivaError` in `core` but a `Response` in `http`.
- `issuesToFields` implemented twice with different path semantics.

---

## Appendix D · Tooling-package audit digest (cli, testing, mcp)

Full audit read every source file, including tests, in the three packages.
Generator path traversal and shell injection were specifically checked and
were **not** found: all spawns use argv arrays, and generator segments are
kebab-cased. `assets.ts` has a careful traversal defense.

### `@kwivajs/cli` (P0)

- **P0 · `{--opt=}` is an empty-string default.**
  `command/signature.ts:64-76` + `command/parse.ts:121-129`. Consequences:
  - `kwiva build` passes `outDir: ""`, so `buildCommand` uses `clientDir =
"client"` and `cleanBuildOutput` deletes everything under it
    (`commands/builtins.ts:45-52`, `commands/build.ts:33,40,242-253`).
  - `kwiva build --out src` recursively deletes the app's source.
  - `queue:work` always passes `queues: [""]` (`commands/ops.ts:233,60-65`).
  - `workflows:work --concurrency=` becomes `0` and always throws
    (`commands/builtins.ts:187-198`).
    → Distinguish "absent default" from empty string; regression-test `build`
    with no flags and `queue:work` with no `--queue`.
- **P0 · `kwiva migrate` fails on the freshly scaffolded app.**
  `loadFolder` accepts any object export (`commands/app.ts:49-61`), and the
  scaffold writes `src/database/migrations/index.ts` exporting an array
  (`commands/scaffold-files.ts:162-163`); `migrate` then calls `up()` on the
  array (`data/src/migrations/runner.ts:123-132`). Aggregator re-exports also
  run migrations twice. Same shape bug for seeders.
- **P1 · `RunOptions.root` is not threaded.** `CommandContext` has no root
  (`core/src/command/define-command.ts:63-75`); commands use `process.cwd()`
  (`commands/builtins.ts:29`, `commands/help.ts:17-20`, `commands/ops.ts:40-41`,
  `make/commands.ts:42-44`), so the documented programmatic API behaves
  differently from the binary.
- **P1 · Dev supervisor doesn't supervise.** Child `exited` is never observed
  (`commands/dev.ts:105-110`), the port is fixed at 3000
  (`server/dev.ts:226,240`), and each server rebuild builds the client twice
  and resets the generation counter (`commands/dev.ts:140-141`,
  `server/dev.ts:152-162`).
- **P1 · `queue:work` returns after 25 ms** (`commands/ops.ts:67-68`), so the
  signal trap is cleared while the worker is still running.
- **P1 · `kwiva test` calls `process.exit`** (`commands/test.ts:8-13`),
  bypassing lifecycle events and `finally` cleanup; the command contract has
  no exit-code channel.
- **P1 · Error contract covers only handler errors.** Parse/context/discovery
  errors escape as raw Bun stacks (`command/runner.ts:97,114-120`,
  `application/run.ts:258`; `bin/kwiva` has no catch).
- **P1 · Leading `--json=true` is not recognized** (`application/flags.ts:116-129`
  vs `:152-162`).
- **P1 · Generated test filenames use the raw user name** (`make/run.ts:82-88`):
  `make:model "My Post"` writes `test/My Post.test.ts` and fails on Windows.
- **P1 · Generator failures print twice** (`make/run.ts:139-143` +
  `make/commands.ts:42-50`).
- **P1 · App commands can be silently unreachable** when they share a name with
  a built-in (`application/registry.ts:15-21`, `application/resolve.ts:19-20`).
- Notable P2s: buffered output drops stderr (`io/output.ts:53-55`); generation
  I/O spawns a Bun process per read/bump (`server/dev.ts:64-113`); full-tree
  stat poll every 250 ms with a never-cleared interval (`commands/dev.ts:57-103`);
  triple app assembly per build; shared fixture mutation across test files;
  unawaited `expect().rejects`; valibot `optional` emits `| null`;
  `publishStubs` counts skipped files as published; `storage:clear` decides by
  disk name not driver; `config:cache` is write-only; `mcp:print-config`
  hardcodes localhost:3000; `startApp` never serves built client assets while
  the scaffold ships a dead script URL; scaffold deps missing for generated
  stubs; generated stub import paths and migration table names are wrong;
  `make:page Home` becomes `/home-page`; ad-hoc path normalization despite
  `bunNormalizePath`; several dead exports; `env` masking is key-name-only;
  read-only commands apply config side effects; queue/event commands operate on
  per-process memory.

### `@kwivajs/testing` (P1)

- **P1 · `withApp` teardown bypasses coordinated shutdown.** It calls
  `server.stop()` and `teardownTestDb()` but never drains `waitUntil` or
  disposes the kernel (`harness/with-app.ts:119-127`); `BootedRoot.shutdown`
  exists (`boot/boot-app-root.ts:219-231,298-311`).
- **P1 · Teardown failure poisons the harness permanently:** the state resets
  run after `await teardown(...)`, so a throw leaves `active = true` and every
  later `withApp` fails as "nested" (`harness/with-app.ts:190-196`).
- **P1 · Config-section singletons leak between tests:** event bus, cache, KV,
  storage, mail config/transport are mutated at boot
  (`boot/config-sections.ts:26-66`) but only some are reset
  (`harness/with-app.ts:119-127`).
- **P1 · `bootAppFromRoot` has no partial-failure cleanup**
  (`boot/boot-app-root.ts:241-297`): a throw after DB configuration leaks the
  kernel, DB handle and global policies.
- **P1 · `modelsByRoot` is an unbounded process-global cache**
  (`boot/boot-app-root.ts:122-138`).
- P2s: teardown masks the test error; `boot!` assertions; `as never` macro
  cast; `openApiOption` computed twice; `createTestClient` swallows route-tree
  import errors; boot tests call `stop()` and leak PGLite; temp dirs not
  removed.

### `@kwivajs/mcp` (P1)

- **P1 · `bindName` is not idempotent.** After a first bind the tool is sealed,
  so a second bind with the same name throws (`tool/define-mcp-tool.ts:32-43`);
  `freezeMcpTool` re-binds (`:70-76`). A tool registered then mounted throws;
  a second CLI invocation in one process throws; `registerMcpTools` freezes
  earlier tools before detecting a duplicate (`:82-94`).
- **P1 · HTTP auth is advisory.** Only `auth: "none"` is enforced
  (`server/create-mcp-fetch.ts:45-53`); `"session"`/`"bearer"` are not verified,
  `resolveScope` defaults to `{}` (`server/factory.ts:175-181`), and the mount
  adds no middleware (`server/mount-controller.ts:86-92`). The raw engine
  handler `createMcpFetch` is also exported from the root barrel (`src/index.ts:9`).
  → Require an explicit scope resolver when `auth !== "none"`, require the auth
  middleware on the mount, and stop exporting the raw handler.
- **P1 · `enabled: false` still mounts** (`server/mount-controller.ts:74-92`).
- **P1 · `ToolProvider.invoke` bypasses the envelope** - no rate limit,
  validation, ability, tenant or audit (`tool/provider.ts:56-60` vs
  `server/factory.ts:128-173`).
- P2s: `forwardedRequest` keeps stale `content-length` and drops `signal`;
  shallow field-map validation (numeric enums never match); nested JSON Schema
  loses `required`; update tools require a full payload; numeric PKs unusable;
  hardcoded server version; mutable defaults and shallow config validation;
  scope-resolver errors escape the tool envelope; raw exception messages leak
  to agents (`server/tool-results.ts:53-61`); user-only rate-limit key;
  duplicate model names fail per request instead of at boot; duplicated
  `isStandardSchema`; per-request tool re-registration.

### Cross-cutting themes from this audit

1. Lifecycle ownership is muddled: the same `stop` vs `shutdown` confusion
   appears in `withApp`, boot tests and `kwiva test`. One rule: long-lived
   resources are owned by the kernel/boot and only `shutdown()` releases them.
2. The `{--opt=}` grammar is ambiguous; one parser detail causes a destructive
   build, a non-functional worker, and a broken workflows command.
3. Global singletons are the main test-isolation risk; reset APIs exist but are
   not called.
4. `root`/cwd is not a first-class context value.
5. Duplication hotspots: `assembleApp` calls in codegen, path normalization,
   global-flag parsing, template substitution, Standard Schema detection.

---

## Appendix E · Data-package audit digest (data, search, storage, workflows)

Full audit read every source file, including tests, in the four packages. No
SQL injection was found in the framework query path: Kysely validates
operators, quotes identifiers and binds values; FTS language is sanitized and
parameterized. Unsafe raw fragments are the explicitly developer-supplied
migration expressions and generated-source interpolation.

### `@kwivajs/data` (P0)

- **P0 · Auto-REST is unsafe by default.**
  `rest/routes.ts:80-150` builds a root builder with no tenant id, checks no
  permission (the model's `options.permission` is never consulted), and passes
  raw bodies to `create`/`update`. With `guarded: []` by default
  (`model/define-model.ts:91`) any column is assignable, including `id`,
  `tenantId` and timestamps. The PATCH path is worse: changing `id` makes
  `persist.updateExisting` compute `pkWhere` from the _new_ id
  (`instance/persist.ts:75-87`, `instance/keys.ts:7-21`), so it can overwrite a
  different row. Cross-tenant list/get/update/delete follows from the missing
  scope. Delete returns 204 for a missing row (`routes.ts:143-147`).
  → Require an explicit actor/tenant in the REST spec, authorize in
  `@kwivajs/http`, guard PK/system/tenant fields, never allow PK changes.
- **P0 · `orWhere` folding is not left-associative.**
  `query/grammars/pg.ts:66-75` keeps `connector = "or"` once seen, so
  `A and B or C and D` compiles to `(((A and B) or C) or D)` instead of
  `((A and B) or C) and D`. `foldGroup` repeats the bug (`:175-190`).
  → Fold by each node's own connector; add a 4-clause mixed-chain test.
- **P1 · Instance writes are non-transactional and skip part of the pipeline.**
  `instance/persist.ts:49-143` never opens a transaction, so a throwing
  `afterCreate`/`afterSave` leaves the row committed. The dirty diff uses
  `JSON.stringify` (`:57-60`), so a bigint field crashes every save; an
  all-`undefined` diff compiles to invalid `update "t" set where …`;
  `prepareWrite` is skipped on update (`:66-70`) but applied twice for
  `firstOrNew` (`read.ts:156-161` + `persist.ts:105-108`).
- **P1 · Empty `whereIn` emits `in ()`** (`clauses/where.ts:147-157`,
  `grammars/pg.ts:98-103`), which Postgres rejects; `findMany([])` throws.
  → Use Kysely's empty-IN handling or an explicit `1 = 0`.
- **P1 · Primary-key resolution disagrees across paths.**
  `ensureImplicitPk` ignores `options.primaryKey`
  (`model/concerns/partition.ts:28-39`), while reads use the option
  (`query/actions/read.ts:107,131`), `pkWhere` scans the flagged field
  (`instance/keys.ts`), and relation loaders use the option
  (`relations/has-many.ts:20`, `many-to-many.ts:24-25`). `find()` can query one
  column while `save()` addresses another.
- **P1 · Tenant scoping is opt-in with silent bypasses.**
  `tenantField: "tenant_id"` (column spelling) resolves to `undefined` and
  applies no filter (`query/compiler.ts:170-173`); lazy relation loads pass no
  tenant (`instance/hydrate.ts:60-76` → `relations/loader.ts:28`) while eager
  loads do; `runtime/db.ts:13-36` `upsert` matches and updates by PK only;
  auto-REST never sets it.
- **P1 · Relation query filters diverge from eager loading.**
  `relations/plans.ts:49-75` applies soft delete and tenant but not the target
  model's global scopes, while eager loading runs the full select; through
  paths ignore through-table scopes (`through.ts:38-45`, `plans.ts:180-209`);
  `whereDoesntHave` uses `not in (subquery)` (`relations-query.ts:137-156`),
  which is wrong for NULL FKs - use `not exists`.
- **P1 · Migration generation from models is incomplete.**
  For a new table only `createTableForModel` is emitted
  (`migrations/generate.ts:96-99`); `specForModel` has columns only
  (`ddl/model-ops.ts:35-44`), so `indexed` fields, composite indexes and FK
  constraints are dropped (`ddl/apply.ts:155-195`); pivots are never generated.
  Index drift compares names only (`generate.ts:26-56`); `checkMatches` is a
  substring test (`render.ts:31-33`); searchable drift ignores changed fields.
  `renderMigration` always names the file `auto_generated` (`render.ts:49`),
  so a second migration cannot be recorded, and it interpolates model names
  unquoted.
- **P1 · Aggregate terminals produce invalid SQL with `withCount`.**
  `query/actions/aggregates.ts:29-53` clears selects but keeps `withCounts`;
  the compiled scalar subquery references the ungrouped outer column
  (`grammars/pg.ts:302-306`) - verified error in PGlite. `value()` resets its
  own `limit(1)` (`aggregates.ts:83-89,94-100`), fetching all rows.
- **P1 · Read-then-write races.** `firstOrCreate`/`updateOrCreate`
  (`read.ts:135-174`) and `upsert` (`runtime/db.ts:13-36`) select then write
  with no locking or unique-conflict handling. `updateOrCreate` spreads
  `{...values, ...match}`, so match values override the requested updates
  (`read.ts:172`).
- **P1 · Nested transaction semantics are wrong.**
  `runtime/transaction.ts:44-49`: a savepoint never flushes the core scope, so
  commit/rollback callbacks registered inside a rolled-back savepoint still run
  when the outer transaction commits; one branch opens an independent base
  transaction that commits even if the outer rolls back (`:66-68` wraps app
  errors as `KwivaError("INTERNAL","Database error")`).
- **P1 · Process-wide mutable state conflicts with multi-app design.**
  Global model registry (`model/register.ts:18-19,46-52`), a single ambient
  PGlite variable overwritten by every dialect creation and never cleared
  (`dialect/pglite.ts:41-64`), ambient Kysely/config (`dialect/kysely.ts:88-89`),
  migration enum config read globally (`migrations/ops/laravel.ts:99-101`),
  model event handlers, query listener, factory sequences, storage/workflow
  singletons.
- **P1 · Competing convention construction.** Index names are built in at
  least five places (`query/naming.ts:38-44`, `migrations/ops/core.ts:49`,
  `ops/indexes.ts:27-39`, `generate.ts:28`, tests helpers); PK and pivot
  conventions are re-derived in several modules; FK derivation ignores
  `RelationDefinition.foreignKey` in DDL but honours it elsewhere
  (`naming.ts:109-123`, `apply.ts:174-180`, `model-ops.ts:74`);
  `tests/helpers.syncSchema` reimplements migrations, so integration tests can
  pass while real migrations differ.
- **P1 · The public type surface is engine-typed and `any`-heavy.**
  `index.ts:73-82` exports `getKysely`/`KyselyInstance` and
  `getPglite(): PGlite` from the app-facing barrel. `QueryBuilder` is a mixin of
  `any`-typed method tables (`grammars/pg.ts:20 type AnyQb = any`) with the real
  types re-declared by hand (`model/types.ts:227-330`). `ModelCore` duplicates
  the runtime static list (`concerns/statics.ts:9-65`) with no compile-time
  link. `Model` invariance forces callers to write `Post as never`.
- **P2s:** builder mutations/terminal side effects (`first()` mutates the
  builder; `exists()` hydrates instances), relation planner clones and drops
  nested morph paths, hardcoded loader conventions and O(n) inverse FK scans,
  `whereHas` capture drops order/limit/select/joins/global scopes,
  `toDriver` JSON-encodes every object (breaks `Uint8Array`, `Blob`, BigInt),
  shallow `cloneState`, shared mutable defaults, `mapDbError` misses causes
  and hides check/serialization errors behind "Database error", instance API
  inconsistencies (`refresh`, `delete` returning true for 0 rows, stale
  relations, field/method shadowing), dead state (`globalsApplied`,
  `void bound`), circular imports, factory/seed issues, `SubQuery` edge cases,
  empty `where` groups.

### `@kwivajs/search`

- P2: `@kwivajs/core` is a runtime dependency used only by tests
  (`package.json:32` vs `src/index.test.ts:3`); two packages for one
  implementation; the shim's type re-exports are a subset of data's.
  → **Owner decision: merge into `@kwivajs/data` now.** Delete the package,
  rewire cli/testing/helpdesk consumers to `@kwivajs/data`, move the identity
  test (`index.test.ts:14-17`) into data, and update the lockfile, barrel
  snapshot and package-map docs.

### `@kwivajs/storage`

- **P1 · Adapter-returned keys are only checked for safety, not tenant
  containment.** `guardMeta` calls `assertSafeKey` only (`storage/disk.ts:118-126`);
  `assertWithinScope` exists (`scope.ts:56-65`) but is used only by `clear()`
  (`disk.ts:230`). A provider returning `other-tenant/secret.txt` passes for
  get/head/list/search.
- **P1 · `DiskLike` is hand-written four times** (`Disk`, `ScopedDisk`,
  `Storage`, `makeMethods`), plus the contracts file; the surfaces already
  drifted (`Storage` lacks `clear`/`calls`/`qualify`, `ScopedStorage` lacks
  `clear`).
- **P1 · `Disk` records upload bodies by default** (`record` defaults true,
  `disk.ts:62`; bodies stored unbounded at `:144-148`).
- P2s: rejected `ready` promise is unhandled and permanent (`disk.ts:63-67`);
  error mapping conflates invalid options with a missing peer
  (`files-adapter.ts:190-212`); `Unauthorized` maps to `STORAGE_UNAVAILABLE`;
  dispose/configure don't invalidate issued disks; global fake views can clear
  each other; `assertSafeKey` allows NUL/empty segments/encoded traversal and
  disagrees with `tenantKeyToken` in `withTenant`; unbounded asset cache.

### `@kwivajs/workflows`

- **P1 · Process-wide runtime singletons leak and collide.**
  `runtime.ts:52-53` holds `current`/`activeWorker` globally; `initWorkflows`
  overwrites `current` without stopping the previous backend (`:63-71`);
  `resetWorkflows` stops only the last worker (`:134-142`); concurrent
  `withWorkflows` calls share one slot (`testing/fake.ts:27-47`).
- **P1 · Engine shapes are cast outside the sealed engine layer.**
  `definition/define-workflow.ts:95-113` casts schema/schedules with
  `as unknown as OwSpec`, and `:131` casts the engine handle. Move adaptation
  into `engine/adapter.ts`.
- P2s: the memory backend ignores pagination cursors, filters, retry policy,
  `rerunWorkflowRun`'s `fromStep`, and schedules (`engine/memory-backend.ts`),
  so tests can pass while production semantics differ; config validation
  drops invalid `runMigrations` instead of throwing and doesn't validate the
  Postgres URL or integer concurrency; logger bridge loses structure;
  redundant `postgres` preflight; `WorkerHandle.worker` exposes the raw engine
  worker (`runtime.ts:29-33`); registration dedupes by JSON key and silently
  skips; a worker snapshots the registry and never sees later workflows.

### Cross-package summary (data group)

| Theme                                                 | Where                                                                | Severity |
| ----------------------------------------------------- | -------------------------------------------------------------------- | -------- |
| Unscoped auto-REST + open mass assignment             | `data/rest/routes.ts`, `model/define-model.ts:91`                    | **P0**   |
| OR-chain folding changes predicates                   | `data/query/grammars/pg.ts:66-75`                                    | **P0**   |
| Non-transactional writes / mutators skipped on update | `data/instance/persist.ts`                                           | P1       |
| PK resolution disagreement / `primaryKey` ignored     | `data/model/concerns/partition.ts`, `query/actions/read.ts`, loaders | P1       |
| Tenant-scope silent bypasses                          | `data/query/compiler.ts:170-173`, lazy loads, `upsert`               | P1       |
| Incomplete model→migration generation                 | `data/migrations/generate.ts:96-99`, `ddl/model-ops.ts`              | P1       |
| Ambient global state vs multi-app design              | data registry/PGlite, storage singleton, workflows runtime           | P1       |
| Duplicated surfaces / competing SQL construction      | data grammar+plans+loaders+helpers, storage 4× `DiskLike`            | P1       |
| Adapter-returned key not tenant-checked               | `storage/disk.ts:118-126`                                            | P1       |
| Runtime singleton leak / fake fidelity                | `workflows/runtime.ts:52-71`, `engine/memory-backend.ts`             | P1/P2    |
| Unused runtime dependency                             | `search/package.json:32`                                             | P2       |

---

## Appendix F · Auth engine replacement plan (included from `auth.md`)

The authoritative, full 624-line plan is
`C:\Users\MartinsDevSpace\.opencode\plan\auth.md`. This appendix records its
decisions and how they intersect this refactor plan.

### Status and fixed decisions

- Planning only; no repository files changed.
- Keep **`@kwivajs/auth`** as the app-facing package name.
- **Hard cutover** to Better Auth (BA) now: native Kwiva auth is replaced,
  greenfield data only, no user/session migration.
- Keep the Kwiva authZ APIs (`definePolicy`, `defineGate`, `can`, `authorize`,
  `whereCan`, `useCan`, …) but compose them over BA admin/organization/ACL as
  the role/ACL source of truth.
- It is a breaking post-v1 change: ADR amendment, major changeset, migration
  guide, scorecard updates and an explicit version decision.
- Hard rules still apply: app code imports only `@kwivajs/*`; BA and
  `@better-auth/*` are sealed inside `@kwivajs/auth`; the graph stays acyclic;
  every app-facing construct remains a `defineX` factory or a plain config
  section.

**Sequencing against this plan (must be decided):** `auth.md` describes a
post-v1 breaking cutover. If it lands **before** v1, the native-auth P0/P1
items in Appendix B are superseded by deletion, and Phase 1/5 auth entries are
dropped. If it lands **after** v1, the native-auth P0s are v1 blockers and get
fixed first. The plan currently keeps both branches explicit rather than
assuming one.

### Target architecture

- `@kwivajs/auth` is the only package allowed to import `better-auth` and the
  `@better-auth/*` adapters it needs.
- Move `packages/auth-better-auth` into `packages/auth/src/server/` (or
  `provider/`) and **delete `packages/auth-better-auth`**.
- `@kwivajs/auth` gains `@kwivajs/data` for `getKysely()`; `@kwivajs/data` must not
  depend on auth.
- BA becomes the sole auth engine: no native session store, password hashing,
  cookie signing, login/register controller, token/reset/2FA/magic-link/OAuth
  runtime remains.
- Kwiva keeps: config normalization/validation, server creation and Elysia
  mounting, session→`AuthScope` mapping, `requireAuth`/`guestOnly`, authZ
  composition, client hooks adapted from the BA client, CLI generators,
  docs/migration.
- Runtime flow: `loadConfig` validates BA config → `createAuthRuntime`
  constructs the BA instance over `getKysely()` → `install` mounts the handler
  at `basePath` (default `/api/auth`) and installs the permission checker →
  `requireAuth`/`guestOnly` call `auth.api.getSession`, map to
  `User`/`Session`, attach `ctx.session`/`ctx.user`/`ctx.can`, stash the scope
  and run downstream in `runWithAuth` → policy checks keep row-aware Kwiva
  rules while role/ACL delegates to BA admin/org APIs.

### Configuration direction

`src/config/auth.ts` stays a plain config section. Proposed `AuthConfig`
covers `appName`, `basePath`, `baseURL`, `env`, `emailAndPassword`,
`socialProviders`, `emailVerification`, `session` (incl. cookie settings),
`secondaryStorage`, `rateLimit`, `trustedOrigins`, `advanced`, plugin
descriptors, `authorization` (provider, ability→resource/action map, policies),
`client` and a test-only block. Validation fails closed in production on a
missing secret, `testUtils`, insecure cookies or missing trusted origins.

- `driver` becomes `"better-auth"` only (native driver removed).
- `session.secret` HMAC is replaced by `BETTER_AUTH_SECRET` env ref.
- `register.createUser` is removed; sign-up goes through BA.
- `emailPassword()`/`magicLink()`/`oauth()` descriptors stay source-compatible
  where possible but map to BA options/plugins.

Reconciliation with this plan: the `secondaryStorage: "redis"` option must
resolve through `@kwivajs/core`'s store drivers (Keyv Redis), **not** the removed
`@kwivajs/store-redis` package. The generic rate limiter moves from `@kwivajs/auth`
to `@kwivajs/core` and `@kwivajs/mcp` is rewired to it.

### Plugin and authorization integration

- All BA features are exposed through Kwiva config/wrappers; apps never import
  BA. Plugin descriptors are enumerated (identity, security, admin/org,
  product/infrastructure, test) with server/client pairs where BA requires
  them.
- Plugin registry lives in `packages/auth/src/plugins/` (one family per file
  plus `index.ts`); deterministic order; duplicate kinds rejected; BA types
  never leak to app code.
- Admin plugin: Kwiva ability map → `createAccessControl` statement and roles;
  server checks via `auth.api.userHasPermission`, client via the admin client;
  `kwiva auth create-admin` wraps the BA CLI.
- Organization plugin: static/dynamic roles, active org context carried on
  `AuthScope` (`organizationId`, `organizationRole`, permissions).
- Evaluation order: resolve BA session/roles → policy `before` hooks → row-aware
  Kwiva rule → BA permission API when delegated → deny by default. Gates use
  the same bridge; `whereCan` stays Kwiva-owned (BA has no row-query API).

### Database, rate limits, tests

- Greenfield BA schema (`user`, `session`, `account`, `verification` + enabled
  plugin tables) through `@better-auth/kysely-adapter` over `getKysely()`.
  Prefer the programmatic `getMigrations` path in dev/test and reviewed SQL
  migrations in production; enable Kysely joins where supported.
- Rate limits use BA's `rateLimit` config (production default 10s/100; dev
  disabled unless enabled), with per-endpoint rules where BA supports them.
  Server-side `auth.api` calls are not rate-limited; Kwiva must apply its own
  limits when needed.
- Unit/integration tests cover config fail-closed rules, plugin mapping,
  session mapping, middleware, `useSession`, policy/gate bridging, `whereCan`,
  rate-limit normalization, production `testUtils` rejection; end-to-end flows
  cover sign-up/in/out, mounted session cookies, mocked OAuth, admin/org grants
  with row-policy denial, JWT/bearer/API-key where supported; gates (barrel,
  engine imports, graph, size, folder convention) are updated intentionally.

### Execution phases (from `auth.md`, with gates)

| Phase | Work                                                                                                                                                                                               | Gate                                           |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| A     | ADR + docs contract, changeset draft                                                                                                                                                               | docs review, no code                           |
| B     | Core seam: move rate limiter to `@kwivajs/core`, extend `AuthScope` additively                                                                                                                     | workspace typecheck, core/mcp tests            |
| C     | Replace package: move adapter, add BA deps, delete native modules, implement config/plugin/server/mount/session/middleware + KV-backed `SecondaryStorage`, delete `auth-better-auth`, update gates | functionality suite, typecheck                 |
| D     | AuthZ bridge: `authorization` config, `ba` metadata on policies/gates, admin/org APIs                                                                                                              | auth tests, functionality gates                |
| E     | Client and hooks: generated auth client wrapper, `useSession`, keep `useCan`                                                                                                                       | typecheck, UI/client tests                     |
| F     | CLI, testing, examples, docs migration                                                                                                                                                             | `bun run ci`, `verify:pack`, `verify:scaffold` |
| G     | Release: full gate, changesets when authorized, migration guide, version decision                                                                                                                  | evidence recorded                              |

### Acceptance criteria

- `@kwivajs/auth` is the only BA importer; `packages/auth-better-auth` no longer
  exists.
- No native auth runtime remains.
- BA handler mounted at `basePath`; email/password and configured plugins work
  on a greenfield DB.
- `requireAuth`, `guestOnly`, `useSession`, `runWithAuth/auth/currentUser` work
  with BA sessions.
- Policies/gates compose BA role/ACL grants with row-policy denial.
- Plugin families are reachable through descriptors; admin/org have
  end-to-end coverage.
- `testUtils` cannot appear in production config; secondary storage is
  KV-backed and config-selectable.
- `@kwivajs/mcp` uses the core rate limiter.
- `bun run ci`, `verify:pack` and `verify:scaffold` are green.
