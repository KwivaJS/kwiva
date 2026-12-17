---
"@kwivajs/ui": patch
---

Keep the full HTTP context on rendered pages: `scopedRequest` now inherits from the request context instead of spreading it, so `ctx.headers`, `ctx.cookies`, `ctx.json`, `ctx.redirect` and `ctx.waitUntil` stay available in page middleware and load functions.
