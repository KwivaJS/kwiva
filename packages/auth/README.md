# @kwivajs/auth

Authentication and authorization for Kwiva. Better Auth is the sole auth
engine and is sealed inside this package: application code imports only
`@kwivajs/*`, never `better-auth` or `@better-auth/*`.

## Install

```bash
bun add @kwivajs/auth
```

## What it owns

- Config normalization and validation for `src/config/auth.ts`.
- Mounting the Better Auth handler at `basePath` (default `/api/auth`).
- Mapping Better Auth `{ user, session }` to Kwiva `User` / `Session` and
  `AuthScope`.
- Middleware: `requireAuth` and `guestOnly`.
- Row-aware policies (`definePolicy`) and gates (`defineGate`, `authorize`,
  `authorizeGate`, `whereCan`), composed over Better Auth admin/organization
  permissions.
- The ambient auth scope (`runWithAuth`, `currentAuth`).
- A KV-backed Better Auth secondary storage.
- Client hooks: `useSession`, `useCan`, `useClientSession`, plus
  `createKwivaAuthClient`.

## Usage

### Configuration

```ts
// src/config/auth.ts
import { emailPassword, magicLink, type AuthConfig } from "@kwivajs/auth";
import { defineConfig, env } from "@kwivajs/core";

export default defineConfig<AuthConfig>({
  appName: "my-app",
  env: { secret: "BETTER_AUTH_SECRET" },
  providers: [
    emailPassword({ minPasswordLength: 8 }),
    magicLink({ expiresIn: 300 }),
  ],
  session: {
    expiresIn: env("AUTH_SESSION_MAX_AGE", 604800),
    cookie: { secure: env("AUTH_COOKIE_SECURE", true), sameSite: "lax" },
  },
  trustedOrigins: ["https://app.example.com"],
});
```

Config names the env keys; secret values stay in the environment. Login,
registration, logout, password reset, magic links, email verification, 2FA,
OAuth, API tokens and admin/organization management are served by Better Auth
at the mount. `basePath` defaults to `/api/auth`; the engine reads its public
URL from `BETTER_AUTH_URL` (the browser client takes `client.baseURL`).

### Protect routes

```ts
import { guestOnly, requireAuth } from "@kwivajs/auth";
import { defineController } from "@kwivajs/http";

export const AccountController = defineController({
  prefix: "/account",
  middleware: [requireAuth()],
  routes: (api) => {
    api.get("/", showAccount);
  },
});

export const LoginController = defineController({
  prefix: "/login",
  middleware: [guestOnly()],
  routes: (api) => {
    api.post("/", login);
  },
});
```

### Policies

**Const names end with `Policy`:**

```ts
import { definePolicy } from "@kwivajs/auth";

export const PostPolicy = definePolicy(
  {
    view: () => true,
    update: (user, post) => user.id === post.authorId,
    delete: (user, post) => user.id === post.authorId,
  },
  { before: (user) => (user?.role === "admin" ? true : null) }
);
```

Abilities are named `{resource}.{action}` (`posts.update`). Check them with
`ctx.can("posts.update", post)` or `can(...)` in ambient scope, or enforce with
`await authorize("posts.update", post)` (throws `ForbiddenError`). `before`
short-circuits with `true`/`false` and falls through on `null`.

### Gates

```ts
import { defineGate } from "@kwivajs/auth";

export const BillingGate = defineGate({
  check: (user) => user?.plan === "pro",
});
```

### Client

```tsx
import { useCan, useSession } from "@kwivajs/auth";

const { user, isPending } = useSession();
const canEdit = useCan("posts.update");
```

## Configuration reference

`AuthConfig` covers providers, session/cookie policy, trusted origins, rate
limits, plugins, admin/organization permissions and secondary storage. See
[`docs/auth.md`](https://github.com/KwivaJS/kwiva/blob/main/docs/auth.md) for
the full contract.

## Main exports

`definePolicy`, `allow`, `deny`, `can`, `cannot`, `authorize`, `whereCan`,
`defineGate`, `checkGate`, `authorizeGate`, `requireAuth`, `guestOnly`,
`resolveSession`, `resolveAuthScope`, `createAuthRuntime`, `mountBetterAuth`,
`createBetterAuthInstance`, `createKvSecondaryStorage`, `buildPlugins`,
`emailPassword`, `magicLink`, `emailOtp`, `oauth`, `passkey`, `username`,
`phoneNumber`, `anonymous`, `oneTap`, `siwe`, `oneTimeToken`, `genericOAuth`,
`apiKey`, `bearer`, `jwt`, `multiSession`, `plugin`, `resolveAuthDefaults`,
`permissionView`, `checkServerPermission`, `useSession`, `useCan`,
`useClientSession`, `createKwivaAuthClient`, `validateAuthConfig`,
`normalizeAuthConfig`.

## Documentation

- <https://kwiva.js.org>
- [Authentication and authorization](https://github.com/KwivaJS/kwiva/blob/main/docs/auth.md)
- [Middleware and auth](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/11-server.md#middleware-and-auth)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivaauth--identity-sessions-policies)
