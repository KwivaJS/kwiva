---
"@kwiva/cli": patch
---

Resolve the client config import in the generated dev/build entry as
`../config/client` (the entry lives in `src/.kwiva/`), so `src/config/client.ts`
is actually bundled instead of failing to resolve.
