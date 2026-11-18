---
"@kwiva/auth": minor
"@kwiva/core": minor
"@kwiva/data": minor
"@kwiva/events": minor
"@kwiva/http": minor
"@kwiva/jobs": minor
---

R2b Wave 2: identity, deferred work, and event plumbing.

`@kwiva/auth` adds signed single-use tokens, password reset, email
verification, magic links, TOTP two-factor with recovery codes, API tokens,
PKCE OAuth clients, and password confirmation. `@kwiva/core` adds the
after-response scope (`afterResponse` / `runWithAfterResponse`) used by
queued work. `@kwiva/http` opens that scope around every handler.
`@kwiva/jobs` adds payload encryption (AES-256-GCM), `dispatchAfterResponse`,
and a transactional outbox (`enqueueOutbox` / `drainOutbox`). `@kwiva/events`
honors `queued` events/listeners with retries and adds `defineSubscriber`.
`@kwiva/data` emits model lifecycle events through `onModelEvent`.
