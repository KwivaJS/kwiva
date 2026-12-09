---
title: ADR-0141 — Better Auth is the sole auth engine in @kwiva/auth
status: Accepted
date: 2026-12-08
---

# ADR-0141 — Better Auth is the sole auth engine in `@kwiva/auth`

## Context

`@kwiva/auth` shipped a native identity stack: session stores, cookie signing,
password hashing, login/register/logout controllers, token/reset/2FA/magic-link
flows and a fixed-window login limiter. A separate `@kwiva/auth-better-auth`
adapter wrapped Better Auth behind `auth.driver: "better-auth"`. Maintaining
both engines duplicated security-sensitive code, split the config surface and
left the native paths with open audit findings (secret leakage in responses,
disabled-by-default login limits, cookie lifetime gaps, no CSRF).

The owner decided to keep the `@kwiva/auth` package name but replace its
internals with Better Auth, as a hard cutover with greenfield data only.

## Decision

1. Better Auth is the sole auth engine in `@kwiva/auth`. The native session,
   password, cookie-signing, login/register controller, token/reset/2FA/
   magic-link/OAuth implementations are removed.
2. `packages/auth-better-auth` is deleted; its adapter moves under
   `packages/auth/src/{provider,server}`.
3. `better-auth` and `@better-auth/*` are sealed engines owned by
   `packages/auth` (engine-imports gate).
4. `@kwiva/auth` depends on `@kwiva/core`, `@kwiva/data` and `@kwiva/http`;
   the `@kwiva/*` graph stays acyclic (`@kwiva/data` does not depend on auth).
5. Kwiva keeps its authorization APIs (`definePolicy`, `defineGate`, `can`,
   `authorize`, `whereCan`, `useCan`) and composes them over BA
   admin/organization ACL: an explicit row-aware policy answers first, then
   the BA-derived permission view, then deny.
6. `src/config/auth.ts` is BA-backed and validated by `validateAuthConfig`;
   production fails closed on a missing secret, test utils, or insecure
   cookies.
7. Secondary storage is a Kwiva-owned BA `SecondaryStorage` adapter over
   `@kwiva/core` KV; Redis, when selected, goes through core store drivers.
8. The generic fixed-window rate limiter moves to `@kwiva/core`; BA's own
   limiter guards BA endpoints.
9. Greenfield schema only: no migration of old Kwiva auth tables.

## Consequences

- `@kwiva/auth` is the only package importing BA engines.
- App code imports only `@kwiva/*`; BA types never leak into app code.
- Existing native auth exports, controllers, stores and tests are deleted;
  this is a breaking change requiring a major changeset and a migration guide.
- `docs/auth.md` becomes the canonical auth reference; framework docs link to
  it.
- The MCP tool envelope imports its rate limiter from `@kwiva/core`.
- Audit findings in the native stack are resolved by deletion rather than by
  patching code that no longer exists.
