---
"@kwiva/auth": patch
---

Fail closed on forwarded client-IP headers when deriving the login rate-limit
key. `clientIp` now ignores `X-Forwarded-For` / `X-Real-Ip` unless the new
`auth.trustProxy` config option (or `AuthControllerOptions.trustProxy`) opts in
with `true` or a number of trusted proxy hops. Spoofed headers can no longer
rotate the lockout key; operators behind a known proxy must configure the
trust policy explicitly.
