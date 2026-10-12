# M5 — Auth

**Goal:** `@kwiva/auth` package: `AuthConfig` section type, sessions, `requireAuth`, `definePolicy`, `useSession`.

**Depends on:** M2 (data), M3 (http).
**Enables:** M4 (UI uses session).

---

## Skills to load

| Skill                            | When                         |
| -------------------------------- | ---------------------------- |
| `clean-architecture`             | All batches — engine seal    |
| `security-and-hardening`         | Batch 5.1 — session security |
| `api-and-interface-design`       | Batch 5.3 — auth API surface |
| `typescript-advanced-types`      | Batch 5.1 — session types    |
| `verification-before-completion` | M5 gate — final verification |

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
- `docs/framework/06-package-map.md` — @kwiva/auth surface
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

- `docs/framework/06-package-map.md` — @kwiva/auth surface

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
bun test test/functionality/
```

Create changeset: `@kwiva/auth` — minor bump — "Authentication, sessions, policies, and useSession hook."

### What DONE looks like

- `packages/auth/src/auth-config.ts` exports `AuthConfig` for
  `src/config/auth.ts`
- `packages/auth/src/session.ts` exports session management functions
- `packages/auth/src/require-auth.ts` exports `requireAuth` middleware
- `packages/auth/src/use-session.ts` exports `useSession` hook
- `packages/auth/src/define-policy.ts` exports `definePolicy`, `can`, `cannot`
- Auth config schema integrated with `@kwiva/core`
- All type-check and pass tests
- Engine-seal and graph gates pass
- Changeset created
