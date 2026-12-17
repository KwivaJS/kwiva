# @kwivajs/auth

Authentication and authorization for Kwiva: sessions, route protection,
row-aware policies, gates and client hooks.

The session engine is sealed inside this package. Application code imports only
`@kwivajs/*`, never the engine.

## Install

```bash
bun add @kwivajs/auth
```

## Quick start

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
OAuth, API tokens and admin/organization management are served by the engine at
the mount. `basePath` defaults to `/api/auth`; the engine reads its public URL
from `BETTER_AUTH_URL`.

## Protect routes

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

## Policies

Const names end with `Policy`:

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

## Gates

```ts
import { defineGate } from "@kwivajs/auth";

export const BillingGate = defineGate({
  check: (user) => user?.plan === "pro",
});
```

## Client hooks

```tsx
import { useCan, useSession } from "@kwivajs/auth";

const { user, isPending } = useSession();
const canEdit = useCan("posts.update");
```

## What you get

- Config normalization and validation for `src/config/auth.ts`.
- Session middleware (`requireAuth`, `guestOnly`) and the ambient auth scope
  (`runWithAuth`, `currentAuth`).
- Policies and gates composed with the engine's admin/organization
  permissions.
- Secondary session storage backed by the KV facade.
- Client session and ability hooks.

## How it fits

`@kwivajs/auth` depends on `@kwivajs/core`, `@kwivajs/data` and
`@kwivajs/http`. The client hooks integrate with `@kwivajs/client`;
`@kwivajs/ui` reads the session during rendering, `@kwivajs/mcp` re-enters the
auth scope per tool call, and `@kwivajs/panel` consumes the
admin/organization permissions.

## Maturity

Stable framework package (`1.0.0`), part of the `1.0.0` release train.

## Documentation

- <https://kwiva.js.org>
- [Authentication and authorization](https://github.com/KwivaJS/kwiva/blob/main/docs/auth.md)
- [Middleware and auth](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/11-server.md#middleware-and-auth)
- [Package map](https://github.com/KwivaJS/kwiva/blob/main/docs/framework/06-package-map.md#kwivaauth--identity-sessions-policies)
