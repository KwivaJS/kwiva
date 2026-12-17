# M5 — Auth

**Goal:** `@kwivajs/auth` package: `AuthConfig` section type, sessions, `requireAuth`, `definePolicy`, `useSession` — plus the upgrade batches: the authorization API (`defineGate`, ambient `authorize`/`can`, `whereCan`, `useSession`-paired `useCan`) and the core identity flows (login/logout/register, session rotation, remember-me, rate limiting, `guestOnly`).

**Depends on:** M2 (data), M3 (http).
**Enables:** M4 (UI uses session).

---

## Skills to load

| Skill                            | When                                          |
| -------------------------------- | --------------------------------------------- |
| `clean-architecture`             | All batches — engine seal                     |
| `security-and-hardening`         | Batches 5.1, 5.5, 5.6 — session/auth security |
| `api-and-interface-design`       | Batches 5.3, 5.5, 5.6 — auth API surface      |
| `typescript-advanced-types`      | Batch 5.1 — session types                     |
| `verification-before-completion` | M5 gate — final verification                  |

---

## Batch 5.1 — auth config section + session mechanics

**Skills:** `typescript-advanced-types`, `security-and-hardening`

**Description:** Implement the `AuthConfig` section type for
`src/config/auth.ts` (no `defineAuth` factory — ADR-0013), and
the session management system (cookie-based, signed, httpOnly).

### Checklist

- [x] Create `packages/auth/src/auth-config.ts`
- [x] `AuthConfig` type (validated by `loadConfig` for `src/config/auth.ts`):
  - `{ providers: [...], session: { secret, maxAge, cookie } }`
  - Providers: `emailPassword()`, `magicLink()`, `oauth(provider)`
- [x] Session management:
  - Cookie-based sessions (signed, httpOnly, secure)
  - Session store interface (pluggable)
  - `createSession(user)`, `destroySession(sessionId)`, `refreshSession(sessionId)`
- [x] Password hashing: bcrypt/argon2 via sealed engine
- [x] Create `packages/auth/src/session.ts`:
  - `getSession(request)` — extract from cookie
  - `commitSession(session, response)` — set cookie
  - `destroySession(session, response)` — clear cookie

### Documentation

- `docs/framework/11-server.md#sessions` — session mechanics
- `docs/framework/11-server.md#auth-providers` — provider config
- `docs/framework/06-package-map.md` — @kwivajs/auth surface
- `docs/framework/adr/ADR-0013-convention-based-assembly.md` — config-only
  auth section

### Commit

```
feat(auth): implement auth config section and session management
```

---

## Batch 5.2 — requireAuth + useSession

**Skills:** `api-and-interface-design`

**Description:** Implement the `requireAuth` middleware for server-side and
`useSession` hook for client-side session access.

### Checklist

- [x] Create `packages/auth/src/require-auth.ts`
- [x] `requireAuth` — middleware that:
  - Extracts session from request
  - Resolves user from session
  - Attaches `ctx.user` and `ctx.session`
  - Short-circuits to `UNAUTHORIZED` if no session
- [x] Create `packages/auth/src/use-session.ts`
- [x] `useSession()` — client-side hook:
  - Reads session from cookie
  - Returns `{ session, user, isLoading }`
  - Pairs with the session endpoint
- [x] Export `requireAuth`, `useSession`

### Documentation

- `docs/framework/11-server.md#requireauth-and-usesession` — auth middleware
- `docs/framework/09-client.md#auth-on-the-client` — client session

### Commit

```
feat(auth): implement requireAuth middleware and useSession hook
```

---

## Batch 5.3 — definePolicy `[parallel with 5.2]`

**Skills:** `api-and-interface-design`

**Description:** Implement `definePolicy` for resource-scoped authorization
rules. Convention-based naming: const name IS the identity — no string name
argument. Const names must end with `Policy` suffix.

### Checklist

- [x] Create `packages/auth/src/define-policy.ts`
- [x] `definePolicy(rules)`:
  ```ts
  const PostPolicy = definePolicy({
    manage: (user, post) => user.id === post.authorId,
    view: () => true,
  });
  ```
  - No string name argument — const reference is the identity
  - Const names must end with `Policy` suffix
- [x] `can(user, action, resource)` — check authorization
- [x] `cannot(user, action, resource)` — inverse check
- [x] Policies are testable directly (no request context needed)

### Documentation

- `docs/framework/11-server.md#policies` — policy pattern
- `docs/framework/07-feature-catalog.md#definepolicy` — definePolicy signature

### Commit

```
feat(auth): implement definePolicy for authorization
```

---

## Batch 5.4 — Package exports + config integration

**Skills:** `clean-architecture`

**Description:** Finalize all exports, add auth config schema, verify gates.

### Checklist

- [x] Export all from `packages/auth/src/index.ts`:
      `AuthConfig`, `definePolicy`, `requireAuth`, `useSession`, `can`, `cannot`
- [x] `AuthConfig` consumed by `loadConfig` for `src/config/auth.ts`
      (validated section, ADR-0013)
- [x] Verify engine-seal test passes
- [x] Verify graph gate passes

### Documentation

- `docs/framework/06-package-map.md` — @kwivajs/auth surface

### Commit

```
feat(auth): finalize package exports and config integration
```

---

## M5 gate

```bash
cd packages/auth
bun run typecheck
bun test
cd ../..
cd packages/core
bun run typecheck
bun test
cd ../..
bun test test/functionality/
```

Create changesets: `@kwivajs/auth` — minor bump — "Gates, ambient authorization, login flows, session rotation, rate limiting."; `@kwivajs/core` — patch — "Ambient auth scope + session remember flag."; `@kwivajs/http` — patch — "Re-enter stashed auth scope around downstream pipeline phases; optional ctx.can."

### What DONE looks like

- `packages/auth/src/auth-config.ts` exports `AuthConfig` for
  `src/config/auth.ts`
- `packages/auth/src/session.ts` exports session management functions
- `packages/auth/src/require-auth.ts` exports `requireAuth` middleware
- `packages/auth/src/use-session.ts` exports `useSession` hook
- `packages/auth/src/define-policy.ts` exports `definePolicy`, `can`, `cannot`
- `packages/auth/src/define-gate.ts` exports `defineGate`, `checkGate`
- `packages/auth/src/policy-registry.ts` exports the registry +
  `policiesFromModules`
- `packages/auth/src/abilities.ts` exports ambient/explicit `authorize`,
  `authorizeGate`, `whereCan`
- `packages/auth/src/use-can.ts` exports `useCan` + seeding surface
- `packages/auth/src/login.ts` exports `attempt`, `login`, `logout`,
  `clientIp`
- `packages/auth/src/rate-limit.ts` exports the fixed-window limiter
- `packages/auth/src/guest-only.ts` exports `guestOnly`
- `packages/auth/src/auth-controller.ts` exports `createAuthController`
  (`POST /auth/login`, `POST /auth/logout`, `POST /auth/register`)
- Auth config schema integrated with `@kwivajs/core`
- All type-check and pass tests
- Engine-seal and graph gates pass
- Changesets created

---

## Batch 5.5 — Authorization API (upgrade)

**Skills:** `security-and-hardening`, `api-and-interface-design`

**Description:** Close the documented-but-missing gap: `defineGate` (const
`Gate` suffix, frozen + branded), policy `before` hooks (non-null
short-circuits, `null` falls through), guest-aware rules (absent users reach
the rule — Laravel `?User`), the policy registry (`PostPolicy` → `post` /
`posts`, plural-tolerant, `policiesFromModules` for `defineApp` discovery),
and the ambient scope (`runWithAuth` / `currentAuth` in `@kwivajs/core` via
`AsyncLocalStorage`; `requireAuth` establishes it, stashes it on the ctx,
and attaches a bound `ctx.can`; the pipeline re-enters it around route
hooks, resolvers, and the handler).
`authorize` (ambient + explicit, throws `ForbiddenError`), `authorizeGate`,
`whereCan` (ambient + explicit per-row filtering), and `useCan` (reads the
server-seeded ability map: explicit prop → React context → ambient map →
false).

### Checklist

- [x] Create `packages/auth/src/define-gate.ts`
- [x] `definePolicy(rules, { before })` + guest pass-through
- [x] Create `packages/auth/src/policy-registry.ts` (+ default registry)
- [x] Core `packages/core/src/context/auth-als.ts` (+ stash helpers)
- [x] `requireAuth` establishes scope, stashes it, attaches `ctx.can`
- [x] http pipeline re-enters the stashed scope downstream (`HttpContext.can?`)
- [x] Create `packages/auth/src/abilities.ts` + `use-can.ts`
- [x] Export the full surface from `packages/auth/src/index.ts`

### Documentation

- `docs/framework/11-server.md#policies` — `before` hook, guest-aware rules
- `docs/framework/11-server.md#gates` — `defineGate` final surface
- `docs/framework/11-server.md#checking-abilities` — ambient semantics
- `docs/framework/07-feature-catalog.md#definegate` — entry
- `docs/framework/06-package-map.md` — @kwivajs/auth surface

### Commit

```
feat(auth): implement defineGate and the ambient authorization API
```

---

## Batch 5.6 — Login / logout / register flow (upgrade)

**Skills:** `security-and-hardening`, `api-and-interface-design`

**Description:** Fortify-style identity flows. `rotateSession` (fixation
protection, preserves remember unless overridden); remember-me as long-lived
sessions under a separate cookie (`kwiva_remember`, 365-day default,
`honorRemember` kill-switch); `attempt` (rate-limit → resolve → verify →
session; uniform `invalid` reason; provider hooks override resolution and
verification; `user.password` scrypt-hash convention); `login` (no
verification, rotates a previous id when given); `logout` (destroys + both
clear-cookie headers); in-memory fixed-window `RateLimiter` (default 5/60s
per IP+email); `guestOnly` (anonymous proceeds with null identity;
authenticated short-circuits to `redirectTo` or `CONFLICT`); `AuthConfig`
gains `register` (presence enables; app-supplied `createUser`, hashed
password in, 8-char minimum default), `remember`, and `rateLimit`
subsections; `createAuthController` mounts `POST /auth/login` (200 +
cookies / 401 uniform / 429 locked / 422 shape), `POST /auth/logout`
(behind `requireAuth`, clears both cookies), `POST /auth/register` (201 +
auto-login; 501-shaped `INTERNAL` when unconfigured).

### Checklist

- [x] `session.ts`: `rotateSession`, remember cookies, `getSession` fallback
- [x] Core `Session.remember?` (additive optional field)
- [x] Create `packages/auth/src/login.ts` + `rate-limit.ts`
- [x] Create `packages/auth/src/guest-only.ts`
- [x] `auth-config.ts`: `register` / `remember` / `rateLimit` + validation
- [x] Create `packages/auth/src/auth-controller.ts`
- [x] Export the full surface; `SessionManager` extended

### Documentation

- `docs/framework/11-server.md#sessions` — rotation, remember-me
- `docs/framework/11-server.md#auth-providers` — attempt orchestration
- `docs/framework/11-server.md` — new login/logout/register subsection
- `docs/framework/07-feature-catalog.md` — attempt/login entries
- `docs/framework/06-package-map.md` — auth surface

### Commit

```
feat(auth): implement login, logout, register flows with rotation and rate limiting
```
