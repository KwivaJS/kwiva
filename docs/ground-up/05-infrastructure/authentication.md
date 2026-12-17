# Authentication

> Session and identity architecture. Engine: Better Auth, sealed in `@kwivajs/auth`.
> Current state: complete server/policy/client surfaces, with engine types leaking.

## 1. Identity model

```ts
interface Session {
  id: string;
  userId: string;
  expiresAt: number;
  remember?: boolean;
}
interface User {
  id: string;
  [k: string]: unknown;
}
```

Both are frozen additive contracts in `@kwivajs/core`. Apps narrow `User` by
declaration merging, not by casting engine records.

## 2. Flow

```
request
  → session cookie / bearer token
  → Better Auth handler (sealed)
  → AuthScope { user, session, roles, abilities }
  → runtime scope (runWithAuth)
  → ctx.session / ctx.user / ctx.can
```

- Identity is resolved by `requireAuth` middleware (or lazily by a guard).
- `ctx.can(ability, resource?)` is the single ability check.
- Authorization logic is in `authorization.md`.

## 3. Cookies

One policy, one helper, no exceptions:

| Attribute   | Default                                                  |
| ----------- | -------------------------------------------------------- |
| `HttpOnly`  | true                                                     |
| `Secure`    | true in production (boot fails if production + insecure) |
| `SameSite`  | `Lax` (session), `Strict` for sensitive actions          |
| `Path`      | `/`                                                      |
| `Max-Age`   | session/remember policy                                  |
| Name prefix | `__Host-` in production where possible                   |

Every cookie issued (session, CSRF, flash, remember) goes through the same helper. A test asserts that no `Set-Cookie` is emitted outside it.

## 4. CSRF

Double-submit token for cookie-authenticated unsafe methods; `SameSite` is defense
in depth, not a replacement. Bearer-token APIs are exempt. The token is issued by
the auth plugin and checked by `csrfMiddleware`.

## 5. API tokens and MCP

- Bearer tokens for machine clients, scoped by abilities and tenant.
- MCP HTTP transport requires a scope resolver; unauthenticated requests get 401
  (current behavior is correct).
- Token storage: hashed at rest; never logged.

## 6. Session storage

- Better Auth's Kysely adapter over the app database (secondary storage optional).
- Session lookup is cached in the cache layer with a short TTL and explicit
  invalidation on logout.
- No session data in a module global.

## 7. Middleware

```ts
export const requireAuth = defineMiddleware(async (ctx, next) => {
  const scope = await resolveAuth(ctx);
  if (!scope)
    return ctx.json(
      { error: { code: "UNAUTHORIZED", message: "Unauthorized" } },
      { status: 401 }
    );
  ctx.session = scope.session;
  ctx.user = scope.user;
  ctx.can = (ability, resource) => checkAbility(scope, ability, resource);
  await next();
});
```

`guestOnly` is the inverse. Both are exported by `@kwivajs/auth`, not by `http`.

## 8. Plugin coverage

Provider descriptors (email/password, magic link, OAuth, passkeys, etc.) map to
Better Auth plugins. Unsupported kinds fail loudly at boot rather than being
silently skipped (current code reports `skipped`).

## 9. Security defaults

- Dev secret: generated only in development; boot fails in production without `AUTH_SECRET`.
- Password hashing: engine default (scrypt/argon2) rather than custom.
- Rate limit auth endpoints.
- No user enumeration in error messages.
- Trusted origins validated (the proxy/trust config applies).
- Session rotation on privilege change.

## 10. Testing

```ts
const app = await createTestApp(Root, {
  replace: [{ token: Auth, with: fakeAuth }],
});
await app.request("/me", { headers: { cookie: "session=..." } });
```

A fake auth provider and a signed test session helper are part of the testing package.

## 11. Open questions

- **Q-A1.** Is Better Auth the right engine long-term, or should sessions be owned? (Seal makes it replaceable.)
- **Q-A2.** Multi-tenant identity: users per tenant or global users with memberships? (Recommend global users + memberships.)
- **Q-A3.** Password reset and email verification in v1? (P1, depends on mail.)
