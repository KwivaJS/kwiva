---
"@kwivajs/cli": patch
---

Scaffold the Better Auth settings a fresh app needs to boot cleanly: `BETTER_AUTH_URL` and a 32+ character secret note in `.env.example`, `trustedOrigins` in `src/config/auth.ts`, and a welcome test that boots the app's own database config (`withApp({ configureDb: true, db: false })`) instead of hitting the auth runtime before a database exists.
