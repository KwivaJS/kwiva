---
"@kwiva/client": patch
---

Send request bodies on `DELETE` calls. Eden Treaty treats DELETE's first
argument as the body, so `callRoute` now uses the `(body, options)` form for
DELETE instead of the GET/HEAD query-only form. Query parameters, headers, and
per-call fetch options continue to pass through the second argument.
