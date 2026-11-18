---
"@kwiva/http": minor
---

Add `redirect()`, `back()` and `away()` free-function twins of `ctx.redirect`
(ADR-0023). The pipeline now re-enters an ambient request scope around both
the before-handle and handler passes so `request()` and these helpers work in
hooks, resolvers and handlers.
