# @kwivajs/auth

## 1.0.0

### Major Changes

- 66db855: Replace `@kwivajs/auth` internals with Better Auth (ADR-0141) and remove the
  `@kwivajs/auth-better-auth` package. Better Auth and `@better-auth/*` are now
  sealed engines of `@kwivajs/auth`; native session, password, login/register
  controller, token/reset/2FA/magic-link/OAuth code is removed. Kwiva keeps its
  authorization APIs and composes them over BA admin/organization ACL.
  `src/config/auth.ts` is BA-backed and validated by `validateAuthConfig`
  (fail-closed in production). The generic rate limiter moved to `@kwivajs/core`.
  This is a breaking cutover with greenfield data only; see `docs/auth.md` and
  the migration guide. `@kwivajs/data` exposes `getKysely` for the sealed provider.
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

### Patch Changes

- Better Auth now mounts on explicit verbs under its full `basePath`, so GET
  session endpoints are not shadowed by the page catch-all and request bodies
  stay unparsed. The configured session cookie name and attributes map onto
  Better Auth's cookie options.
- fd38f28: Fail closed on forwarded client-IP headers when deriving the login rate-limit
  key. `clientIp` now ignores `X-Forwarded-For` / `X-Real-Ip` unless the new
  `auth.trustProxy` config option (or `AuthControllerOptions.trustProxy`) opts in
  with `true` or a number of trusted proxy hops. Spoofed headers can no longer
  rotate the lockout key; operators behind a known proxy must configure the
  trust policy explicitly.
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
- Updated dependencies
- Updated dependencies [6badfb6]
- Updated dependencies [0070b41]
- Updated dependencies [76fa9eb]
- Updated dependencies [911ae72]
- Updated dependencies [7279845]
- Updated dependencies [66db855]
- Updated dependencies [6badfb6]
- Updated dependencies [66db855]
- Updated dependencies [aeec933]
- Updated dependencies [ca040b2]
- Updated dependencies [e54653a]
- Updated dependencies [66db855]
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
  - @kwivajs/data@1.0.0

## 0.2.0

### Minor Changes

- 511f51f: R2b Wave 2: identity, deferred work, and event plumbing.

  `@kwivajs/auth` adds signed single-use tokens, password reset, email
  verification, magic links, TOTP two-factor with recovery codes, API tokens,
  PKCE OAuth clients, and password confirmation. `@kwivajs/core` adds the
  after-response scope (`afterResponse` / `runWithAfterResponse`) used by
  queued work. `@kwivajs/http` opens that scope around every handler.
  `@kwivajs/jobs` adds payload encryption (AES-256-GCM), `dispatchAfterResponse`,
  and a transactional outbox (`enqueueOutbox` / `drainOutbox`). `@kwivajs/events`
  honors `queued` events/listeners with retries and adds `defineSubscriber`.
  `@kwivajs/data` emits model lifecycle events through `onModelEvent`.

### Patch Changes

- 511f51f: R1: reorganize the flat source into domain folders (`config/`, `session/`,
  `middleware/`, `login/`, `policy/`, `gate/`, `controller/`, `client/`) and
  remove the unused `@kwivajs/data` dependency. Public barrel unchanged.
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

- a76d6ec: Gates, ambient authorization, login flows, session rotation, rate limiting.
- 711ad16: Authentication, sessions, policies, and useSession hook.

### Patch Changes

- 746a1ea: Clear the login rate-limit window after a successful credential check
  (Laravel's `RateLimiter::clear`), so repeated successful logins from the same
  IP + email can no longer exhaust the attempt budget and lock an account out.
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
  - @kwivajs/core@0.1.1
  - @kwivajs/data@0.1.1
  - @kwivajs/http@0.1.0

## 0.0.1

### Patch Changes

- Updated dependencies [eb99db8]
- Updated dependencies [5c60662]
  - @kwivajs/core@0.1.0
  - @kwivajs/data@0.1.0
  - @kwivajs/http@0.0.1
