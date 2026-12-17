---
"@kwivajs/testing": minor
---

Add `withApp`'s `configureDb` option: boot the database from the app's `src/config/database.ts` (use with `db: false`) when a boot-time runtime such as auth needs it before the test body runs. The shared boot seam also reads page middleware from the `pages` config section, with the explicit boot option and app declaration still taking precedence.
