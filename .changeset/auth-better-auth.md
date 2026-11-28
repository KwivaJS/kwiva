---
"@kwiva/data": minor
"@kwiva/auth-better-auth": minor
---

Add the `@kwiva/auth-better-auth` provider package with an internal Kysely-backed
Better Auth server, session resolution, and Elysia mounting. Select it with
`auth.driver: "better-auth"` in `src/config/auth.ts`; credentials stay in the
environment or the Cloud secret store. `@kwiva/data` exposes `getKysely` for
provider adapters, not as an app-facing factory.
