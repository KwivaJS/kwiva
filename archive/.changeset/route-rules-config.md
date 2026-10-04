---
"@kwiva/core": minor
"@kwiva/config": minor
"@kwiva/http": minor
"@kwiva/schema": minor
"@kwiva/cli": minor
---

Move engine route rules from a factory to configuration.

- **`@kwiva/config`** — `defineConfig({ routes })` on the `kwiva.config.ts` entry
  declares path-keyed engine route rules (`cache`/`swr`/`isr`/`static`/
  `prerender`/`redirect`/`proxy`/`headers`/`cors`/`rateLimit`). `RouteRules` /
  `RouteRulesMap` are re-exported.
- **`@kwiva/core`** — new cross-cutting `RouteRules`, `RouteRulesMap`,
  `CacheRouteRule`, `CorsRouteRule`, and `RateLimitRouteRule` types.
- **`@kwiva/http`** — **removes** `defineServerRoute`, `ServerRoute`,
  `toRouteRules(list)`, and the old `RouteRules` shape. Adds
  `route-rules.ts` with `toEngineRouteRules`, `toRouteRules(map)`, and
  `mergeRouteRules`. `buildServer` now receives route rules derived from the
  config entry (`kwiva build` wires it through).
- **`@kwiva/schema` / `@kwiva/data` (`defineModel`)** — accepts inline `cache`
  (query-result cache: `ttl`/`tags`/`swr`) and `rateLimit` (`max`/`per`); both
  are additive IR options (ADR-0020). Generated routes carry the inline
  rate-limit rule.
- **`src/config/server.ts`** — documents the `server` domain (`port`, `host`),
  now consumed by boot and included in the config-folder table.

Raw infra handlers (e.g. `/healthz`) are ordinary `defineController` routes.
