---
"@kwiva/core": minor
"@kwiva/store-redis": minor
---

Add the opt-in `@kwiva/store-redis` provider: an `ioredis`-backed
`StoreDriver` with `defineRedisStore`, `RedisStore`, and `installRedisStore`.
`@kwiva/core` gains an additive external-driver registry so
`createStore({ driver: "redis-direct" })` resolves to the provider.
