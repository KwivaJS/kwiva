---
"@kwiva/core": patch
"@kwiva/data": minor
"@kwiva/events": patch
"@kwiva/jobs-pg-boss": minor
"@kwiva/testing": minor
---

Add the `helpdesk-app` reference example and the additive framework seams it
needs: `openAPI`, `enforceAutoRestPermissions` and `pageMiddleware` options on
`bootAppFromRoot`; identity-based deduplication during discovery and a service
factory filter; `getPglite()` for sharing the embedded database; the
`createEventBus` barrel export; and pg-boss's native PGLite adapter with an
async queue disposer.
