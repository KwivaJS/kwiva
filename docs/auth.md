# Authentication and authorization

`@kwivajs/auth` is the app-facing auth package. Better Auth (BA) is the sole
auth engine and is sealed inside it: application code imports only
`@kwivajs/*`, never `better-auth` or `@better-auth/*`. Kwiva keeps the stable
surfaces around the engine:

- config normalization and validation for `src/config/auth.ts`;
- Elysia mounting of the BA handler;
- session → `@kwivajs/core` `AuthScope` mapping;
- `requireAuth` / `guestOnly` middleware;
- row-aware policies and gates, composed over BA admin/organization ACL;
- client hooks (`useSession`, `useCan`);
- a KV-backed BA `SecondaryStorage` adapter.

See ADR-0141 for the decision record.

## Architecture

```
request
  └─ requireAuth / guestOnly
       ├─ resolve BA instance (options → app state → config section)
       ├─ instance.api.getSession({ headers })
       ├─ map BA { user, session } → Kwiva User / Session
       ├─ build permission view from BA roles + Kwiva ability map
       ├─ stash AuthScope on ctx, runWithAuth(scope, next)
       └─ ctx.can(ability, resource)
            ├─ explicit Kwiva policy answers first (row-aware)
            ├─ else BA-derived permission view
            └─ else deny
```

The BA fetch handler is mounted at `basePath` (default `/api/auth`) by
`createAuthRuntime(...).install(app, server)` or `mountBetterAuth(server,
config)`. Login, registration, logout, password reset, magic links, email
verification, 2FA, OAuth, API tokens and admin/organization management are
served by BA at that mount.

## Configuration

`src/config/auth.ts` is a plain config section (not a `defineX` construct),
validated by `validateAuthConfig` through `loadConfig`.

```ts
import {
  emailPassword,
  magicLink,
  oauth,
  plugin,
  type AuthConfig,
} from "@kwivajs/auth";
import { defineConfig, env } from "@kwivajs/core";

export default defineConfig<AuthConfig>({
  appName: "my-app",
  env: { secret: "BETTER_AUTH_SECRET" },
  providers: [
    emailPassword({ minPasswordLength: 8 }),
    magicLink({ expiresIn: 300 }),
    oauth("github", { scope: ["read:user"] }),
  ],
  plugins: [plugin("organization", { creatorRole: "owner" })],
  session: {
    expiresIn: env("AUTH_SESSION_MAX_AGE", 604800),
    cookie: { secure: env("AUTH_COOKIE_SECURE", true), sameSite: "lax" },
  },
  trustedOrigins: ["https://app.example.com"],
  secondaryStorage: "kv",
  rateLimit: { enabled: true, window: 10, max: 100 },
  authorization: {
    provider: "admin",
    abilities: {
      "posts.update": { resource: "posts", actions: ["update"] },
    },
    roles: {
      admin: { posts: ["create", "update", "delete"] },
      user: { posts: ["create"] },
    },
    defaultRole: "user",
  },
});
```

Secrets are env **references** (`env.secret` is an env var name), never
literal values. OAuth credentials are env references too: `oauth("github")`
defaults to `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`.

`driver` and `baseURL` were removed: Better Auth is the only engine, and it
reads its public URL from `BETTER_AUTH_URL` (the browser client takes
`client.baseURL`). Validation rejects both keys with a migration hint, and
rejects unknown keys so a typo cannot silently do nothing.

### Defaults

`resolveAuthDefaults()` is pure and exported; `normalizeAuthConfig` applies it.

| Key                                      | Default                                                            |
| ---------------------------------------- | ------------------------------------------------------------------ |
| `appName`                                | `"Kwiva"`                                                          |
| `basePath`                               | `"/api/auth"`                                                      |
| `session.expiresIn`                      | 7 days (seconds)                                                   |
| `session.updateAge`                      | 1 day                                                              |
| `session.freshAge`                       | 1 day                                                              |
| `session.cookie`                         | `httpOnly`, `path: "/"`, `sameSite: "lax"`, `secure` in production |
| `rateLimit`                              | `10s / 100` in production, disabled in development                 |
| `rateLimit.enabled`                      | `false` unless production                                          |
| `advanced.database.joins`                | `true`                                                             |
| `advanced.useSecureCookies`              | mirrors the environment (true in production)                       |
| `emailPassword.minPasswordLength`        | `8`                                                                |
| `emailPassword.autoSignIn`               | `true`                                                             |
| `emailPassword.requireEmailVerification` | `false`                                                            |

### Section reference

| Key                                                      | Meaning                                                                                           |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `appName`                                                | Name shown by the engine.                                                                         |
| `basePath`                                               | Handler mount path (default `/api/auth`).                                                         |
| `env`                                                    | Env var names (`secret`, provider credentials).                                                   |
| `providers`                                              | Login methods, each with its own options (`emailPassword`, `magicLink`, `oauth`, `passkey`, ...). |
| `plugins`                                                | Capabilities (`admin`, `organization`, `twoFactor`, billing, test utils).                         |
| `emailVerification`                                      | Verification sender, expiry and sign-up behavior.                                                 |
| `session`                                                | Lifetimes, cookie cache, cookie attributes, database persistence.                                 |
| `secondaryStorage`                                       | `"kv"`, `{ kind: "kv" }` or `{ kind: "redis", urlEnv }`.                                          |
| `rateLimit`                                              | Window/max, storage and per-path rules.                                                           |
| `trustedOrigins`                                         | Allowed origins for CSRF/origin checks.                                                           |
| `advanced`                                               | Database ids/joins, cookies, IP headers, background tasks.                                        |
| `authorization`                                          | Ability map, roles, policies, admin/org settings.                                                 |
| `user` / `account` / `verification`                      | Model names and engine behavior; custom user fields.                                              |
| `hooks` / `telemetry` / `disabledPaths` / `experimental` | Engine extras.                                                                                    |
| `client`                                                 | Browser client options.                                                                           |
| `test`                                                   | Test-only switches, rejected in production.                                                       |

## Providers

Login methods own their configuration:

```ts
providers: [
  emailPassword({ minPasswordLength: 8, requireEmailVerification: true }),
  magicLink({ expiresIn: 300 }),
  oauth("github", { scope: ["read:user"] }),
  passkey(),
];
```

Each factory returns a descriptor (`{ kind, options }`) and can be called with
no arguments. `emailPassword()` fills the engine's email/password fields;
`oauth()` fills social providers; plugin-backed providers (magic link, email
OTP, passkey, username, phone, anonymous, one-tap, SIWE, one-time token,
generic OAuth, API key, bearer, JWT, multi-session) are folded into plugin
descriptors. Capabilities stay in `plugins`; a login method in that list is
rejected.

## Policy decision helpers

Policy rules return booleans; `allow()` and `deny()` name the intent:

```ts
import { allow, definePolicy, deny } from "@kwivajs/auth";

export const PostPolicy = definePolicy({
  update: (user, post) => (post.authorId === user.id ? allow() : deny()),
});
```

## Plugins

Plugins are selected by descriptor, never by importing the engine:

```ts
import { plugin } from "@kwivajs/auth";

plugins: [
  plugin("twoFactor"),
  plugin("organization", { creatorRole: "owner" }),
  plugin("admin", { defaultRole: "user" }),
];
```

`buildPlugins` maps descriptors to engine server and client plugins in a
deterministic order (identity first, admin/org next, billing last, `testUtils`
last). Duplicate kinds are rejected by validation. Kinds without an
implementation in the installed engine version are reported as `skipped` and
are descriptor-only.

**Supported at cutover:** email/password, email verification/reset,
OAuth/social, magic link, email OTP, 2FA, username, phone number, anonymous,
generic OAuth, one-tap, SIWE, one-time token, admin, organization, JWT,
bearer, multi-session, OpenAPI, test utils (test-only).

**Descriptor-only until separately hardened:** SCIM, SSO, OAuth provider, MCP
auth, device authorization, CIMD, captcha, HIBP, i18n, last-login-method,
OAuth proxy, sentinel/dashboard/audit/billing/community plugins.

## Authorization

Kwiva keeps its authorization API and composes over BA:

```ts
const PostPolicy = definePolicy(
  {
    update: (user, post: Post) => post.authorId === user.id,
  },
  { ba: { resource: "posts", actions: ["update"] } }
);

can("posts.update", post); // ambient: policy first, then BA ACL
authorize("posts.update", post); // throws ForbiddenError on denial
whereCan("posts.update", rows); // row-aware filtering, always Kwiva-owned
```

Evaluation order is deny-by-default:

1. explicit Kwiva policy (`before` hook, then rule) when it answers;
2. otherwise the BA-derived permission view from admin/organization roles;
3. otherwise deny.

`whereCan` stays Kwiva-owned: BA has no row-query API. Role/ACL truth comes
from the admin/organization plugins; record-level decisions stay in Kwiva
policies.

Server code that needs the engine's own answer can call
`checkServerPermission(instance.api, headers, ability, config, scope)`, which
delegates to `userHasPermission` or `hasPermission`.

## Secondary storage

`secondaryStorage` lets BA keep sessions, verification values and rate-limit
counters outside the main database. The adapter is Kwiva-owned
(`createKvSecondaryStorage`) and backed by `@kwivajs/core` KV with TTL, prefixing
and `get` / `getAndDelete` / `increment` / `set` / `delete`. Redis is never
imported by app code: when the selector names Redis, the app's
`src/config/kv.ts` chooses the driver and core owns the connection.

## Rate limiting

BA's rate limiter guards BA endpoints (`rateLimit` config; production defaults
10s / 100 requests, development disabled unless enabled). Server-side
`instance.api` calls are not rate-limited. The generic fixed-window limiter
used by MCP tool traffic lives in `@kwivajs/core` (`createRateLimiter`,
`defaultRateLimiter`).

## Client

```ts
import { createKwivaAuthClient } from "@kwivajs/auth";

const auth = createKwivaAuthClient({ baseURL: "/api/auth" });
const { user, session, isLoading, refresh } = auth.useSession();
```

`useSession` adapts the BA React client to the Kwiva result shape
`{ session, user, isLoading, refresh }` (a direct fetch adapter is also
available). `useCan` remains Kwiva-owned.

## Middleware

```ts
const RequireAuth = requireAuth();
const GuestOnly = guestOnly({ redirectTo: "/login" });
```

`requireAuth` attaches `ctx.session`, `ctx.user` and `ctx.can`, and installs
the ambient scope. `guestOnly` lets anonymous requests through with null
identity and redirects (or 409s) authenticated ones.

## Database and migrations

This is a greenfield cutover: old Kwiva auth tables are not migrated. BA owns
`user`, `session`, `account` and `verification`, plus enabled plugin tables.
BA writes through `@better-auth/kysely-adapter` over `@kwivajs/data`'s
`getKysely()`, so `@kwivajs/data` remains the only SQL-writing package.

Generate schema SQL with the BA CLI through the Kwiva wrapper and apply it
through Kwiva migrations. Dev/test may use the programmatic migration path;
production applies reviewed SQL. Enable `advanced.database.joins` for Postgres
when supported.

## Migration from native Kwiva auth

- `auth.driver` is removed: Better Auth is the only engine.
- `auth.baseURL` is removed: use `BETTER_AUTH_URL` (or `client.baseURL`).
- `auth.emailAndPassword` and `auth.socialProviders` are removed: use
  `providers: [emailPassword({ ... })]` and `oauth("github", { ... })`.
- `session.secret` (HMAC) is replaced by the `BETTER_AUTH_SECRET` env ref.
- `register.createUser` is removed; sign-up goes through the engine.
- `magicLink()` is now a provider (plugin-backed); `oauth(name)` fills social
  providers.
- Native login/register/logout controllers and session endpoints are gone;
  use the engine handler at `basePath`.
- Native session/user stores and password hashing are gone.
- `createRateLimiter` moved to `@kwivajs/core`.
