---
"@kwiva/core": minor
"@kwiva/store-redis": minor
---

Add the opt-in `@kwiva/store-redis` provider: an `ioredis`-backed `StoreDriver`
with `installRedisStore` and an internal `createRedisStore` builder. Select it
with `cache.driver` or `kv.driver: "redis-direct"` plus an `env.url` key in
`src/config/cache.ts` or `src/config/kv.ts`; the URL is read from the environment
or Cloud secret store, never from config literals. `@kwiva/core` gains an
additive external-driver registry so `createStore({ driver: "redis-direct" })`
resolves to the provider.
