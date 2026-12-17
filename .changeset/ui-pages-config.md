---
"@kwivajs/ui": minor
---

Add the `pages` config section: `src/config/pages.ts` can now attach server-only middleware to discovered page patterns, keeping page modules isomorphic. Exposed as `PagesConfig`/`PageMiddlewareFactory` and `validatePagesConfig` from `@kwivajs/ui/server`.
