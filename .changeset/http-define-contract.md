---
"@kwiva/http": minor
---

Add `defineContract`, the typed request/response contract factory (ADR-0015). A contract bundles sectioned request schemas (`body`, `query`, `params`, `headers`, `cookie`) with `authorize`/`prepare` hooks and a response side (`schema`, `status`, `transform`), and types the route handler's `ctx.input` from the declared schemas. Route params also infer from the path template, with an explicit `params` schema winning. The pipeline now validates every declared input section (previously only `body`/`query` ran). Fully backward compatible: raw `input`/`output` routes keep working with untyped `ctx`.
