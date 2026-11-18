---
"@kwiva/http": minor
---

R2b Wave 1: routing and middleware depth. Routes accept `bind` for route model
binding (resolved after middleware, before authorization; missing records 404)
and `name` for URL generation; `api.group()` nests prefixes, names, middleware,
and bindings. New `routeUrl(manifest, name, params)` reverses a manifest entry.
Middleware can be referenced by group name (`middlewareGroups` at controller or
boot scope), and the package ships built-in `cors`, `csrf`, and `rateLimit`
middleware plus `ctx.header`/`setHeaders`/`json`/`text`/`noContent`/`ip`
helpers (headers are applied by the pipeline finalizer).
