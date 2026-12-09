---
"@kwiva/auth": major
"@kwiva/data": minor
---

Replace `@kwiva/auth` internals with Better Auth (ADR-0141) and remove the
`@kwiva/auth-better-auth` package. Better Auth and `@better-auth/*` are now
sealed engines of `@kwiva/auth`; native session, password, login/register
controller, token/reset/2FA/magic-link/OAuth code is removed. Kwiva keeps its
authorization APIs and composes them over BA admin/organization ACL.
`src/config/auth.ts` is BA-backed and validated by `validateAuthConfig`
(fail-closed in production). The generic rate limiter moved to `@kwiva/core`.
This is a breaking cutover with greenfield data only; see `docs/auth.md` and
the migration guide. `@kwiva/data` exposes `getKysely` for the sealed provider.
