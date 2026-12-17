# Migrating to v1.0

This guide covers moving a Kwiva 0.x app to the 1.0 contract. The changes are
deliberately small: the 23-factory surface, folder conventions and model IR
stay the same. Each item below is a change you may need to make; the release
version decision is recorded in
[20](../../engineering/v1-readiness/20-breaking-api-recommendations.md).

## 1. Update dependencies

All framework packages move to `1.0.0` together. Optional adapters stay at
`0.x` and are upgraded only when you use them.

```json
{
  "dependencies": {
    "@kwivajs/core": "^1.0.0",
    "@kwivajs/http": "^1.0.0",
    "@kwivajs/data": "^1.0.0"
  }
}
```

Run `bun install --frozen-lockfile`, then `bun run typecheck` and `bun test`.
Every published package ships both `dist` and `src`, so the Bun export
condition resolves under Bun and TypeScript reads the declaration files.

## 2. Raw query values may be arrays

`ctx.query` is now `QueryValues` — `Record<string, string | string[]>`.
`ctx.input.query` is unchanged (`Record<string, unknown>`) because a route
schema may parse a value into any type.

```ts
// before
const q = ctx.query["q"] ?? "";

// after (single-value contract)
const raw = ctx.query["q"];
const q = Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
```

The pinned Elysia beta currently keeps only the last value of a repeated key;
the type admits arrays so a future adapter can surface all values without a
second breaking change. Narrow at the boundary, not in every handler. A
`queryString()` helper is demonstrated in
`examples/helpdesk-app/src/ui/lib/query.ts`.

## 3. Unit seams reject primitives

`AppDefinition` registration arrays (`controllers`, `services`, `models`, …)
are structural `object` types instead of empty interfaces. An additive unit
that is a plain string or number now fails typechecking — which is correct:
units are factory-produced objects. Custom cross-package unit types should
describe at least one member rather than being passed as `{}`.

## 4. Database ownership

`configureDatabase()` is a deprecated compatibility shim for CLI commands and
seeds that run outside a kernel scope. Requests and tests should use the
app-owned handle installed at boot:

```ts
// inside a kernel scope (withApp / bootAppFromRoot / createKernel)
getKysely(); // resolves ctx.database first, falls back to the shim
```

Two apps with different databases can boot in one process; row-level isolation
is tested. Apps that only used `configureDatabase()` keep working during the
deprecation window — no immediate edit is required.

## 5. `ctx.services` does not exist

Services live on the app context. From a request use
`loadService(MyService, ctx)` (or `ctx.context.services`); from a
`defineListener` handler use `ctx.ctx`, the optional app context on
`ListenerContext`. See [dependency-injection.md](dependency-injection.md).

## 6. Responses, DI and testing ergonomics

- `ctx.html(body, init?)` is the new HTML response helper alongside `json`
  and `text`. Replace ad-hoc `new Response(html, { headers: ... })`
  construction in simple handlers.
- Per-request values come from `defineApp({ resolve: [[name, resolver]] })`,
  applied after middleware/bindings/auth and before the handler. There is no
  container to configure; boot overrides are passed to `createKernel({
services })`.
- `withApp` exposes `http.get/post/...` helpers and a
  `nesting: "reuse"` option. `createHttpHelpers(handler, baseUrl)` is exported
  for custom harnesses. Existing `server.handle(new Request(...))` tests keep
  working.

## 7. CLI and scaffold

- `kwiva -h` now works globally before the command word; after a command,
  `-h`/`--help` still reaches that command's generated help.
- `kwiva new` (alias `create`) writes a complete runnable app: dependencies,
  strict standalone `tsconfig.json`, `bootstrap/app.ts`, config sections, a
  welcome controller, a first test, README and `.gitignore`. `kwiva dev` and
  `kwiva serve` are the entries; there is no app-owned server file. Existing
  apps are unaffected; new apps need no manual edits to install, typecheck,
  test or serve.
- There are 19 `make:*` generators plus `make:crud`. Generated tests now
  import the generated module instead of asserting `expect(true)`.

## 8. Engine pin and deployment

Elysia stays pinned to `2.0.0-beta.30`: no stable Elysia 2 exists, and rc.6/
rc.7 break WebSocket upgrades on Bun 1.4. The risk is accepted in
[ADR-0136](adr/ADR-0136-elysia-beta-risk-acceptance.md). Kwiva is Bun-first;
see [deployment.md](deployment.md) for the recommended topology, health
endpoint, proxy trust and graceful shutdown. There is no Nitro-style preset
layer and no multi-runtime portability promise.

## 9. Features intentionally not in v1

M12 Studio/ui-kit, cloud/CMS/AI feature specs, decorator DI, module graphs,
GraphQL in core, multi-value `Set-Cookie` headers and nested `morphTo` paths
are deferred or rejected. The full list with reconsideration criteria is in
[21](../../engineering/v1-readiness/21-deferred-features.md).

## 10. Auth: native Kwiva auth → Better Auth

This is a breaking cutover with greenfield data only (ADR-0141). Old Kwiva auth
tables and sessions are not migrated.

- `@kwivajs/auth-better-auth` is gone; `@kwivajs/auth` now contains the Better Auth
  adapter. Remove the old package from `package.json`.
- `auth.driver` is removed: Better Auth is the only engine. `auth.baseURL` is
  removed too; use `BETTER_AUTH_URL` (or `client.baseURL`).
- Top-level `auth.emailAndPassword` / `auth.socialProviders` are removed. Use
  `providers: [emailPassword({ ... })]` and `oauth("github", { ... })`.
- `session.secret` (HMAC) is replaced by the `BETTER_AUTH_SECRET` env var
  referenced through `auth.env.secret`.
- `register.createUser` is removed; sign-up goes through Better Auth.
- `magicLink()` stays a provider (plugin-backed).
- Native login/register/logout controllers, `sessionController`, session/user
  stores and `hashPassword`/`verifyPassword` are removed. Mount the BA handler
  with `createAuthRuntime(...).install(appCtx, server)`.
- `createRateLimiter` and its types moved to `@kwivajs/core`.
- Apply the Better Auth schema to a fresh database and set
  `BETTER_AUTH_SECRET` before deploying.
- See [docs/auth.md](../auth.md) for the config reference and examples.

## 11. Panel internal tables

Enabling Panel (`src/config/panel.ts` with `enabled: true`) registers Panel's
internal models in the app definition, so `kwiva migrate` creates their tables
alongside the app's own. With Panel disabled or unconfigured, nothing is
registered.

`@kwivajs/audit` owns `audit_events` (Panel's explorer reads it; the old
`panel_audit_events` table is gone). Panel owns `panel_preferences`, `panel_saved_views`,
`panel_notifications`, `panel_action_requests`, `panel_dashboards`,
`panel_settings`, `panel_revisions`, `panel_comments`, `panel_attachments`,
`panel_subscriptions`, `panel_shares`, and `panel_imports` / `panel_exports`
when the import feature (`resources.import`) is enabled.

- The models are registered only when Panel is enabled, so `kwiva migrate`
  includes them.
- Every table carries an optional `tenant_id` column plus timestamps.
- A queued prune job deletes rows older than `audit.retentionDays` (audit,
  notifications, exports, imports, revisions and action requests).
- The models are not app-facing REST routes; Panel reads and writes them
  through its own persistence and RPC layer.

## Upgrade checklist

- [ ] Framework dependencies updated to `1.0.0`; adapters left at 0.x.
- [ ] Raw `ctx.query` reads narrowed where a single string is assumed.
- [ ] Custom `AppDefinition` unit seams no longer pass primitives.
- [ ] `ctx.services` replaced with `loadService()` or `ctx.context.services`.
- [ ] Optional `ctx.html` helper adopted where it simplifies handlers.
- [ ] Panel enabled: `kwiva migrate` applied the internal Panel tables and `audit.retentionDays` is set.
- [ ] `bun run typecheck`, `bun test`, `bun run ci` green.
- [ ] Deployment uses `kwiva serve` (or `startApp()`), `/health`, and `SIGTERM` drain.

Cross-references: [api-reference.md](api-reference.md),
[dependency-injection.md](dependency-injection.md),
[deployment.md](deployment.md),
[10-database.md](10-database.md#v1-orm-scope-frozen).
