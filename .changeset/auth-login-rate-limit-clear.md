---
"@kwiva/auth": patch
---

Clear the login rate-limit window after a successful credential check
(Laravel's `RateLimiter::clear`), so repeated successful logins from the same
IP + email can no longer exhaust the attempt budget and lock an account out.
