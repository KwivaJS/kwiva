---
"@kwivajs/auth": patch
---

Lengthen the non-production fallback secret past Better Auth's 32-character recommendation so local boots stop warning when no secret is configured. Production still fails closed without `BETTER_AUTH_SECRET`.
