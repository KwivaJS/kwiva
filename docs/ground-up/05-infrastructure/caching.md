# Caching

> Cache and KV as instance-scoped infrastructure with a small, complete store contract.

## 1. Layers

```
Cache / Kv facade      tags, TTL, single-flight, namespaces, tenant prefix
      │
StoreDriver contract   get/set/delete/has/clear/keys + batch + increment
      │
Keyv adapter           memory | file/sqlite | redis | postgres
```

`keyv` stays sealed in `@kwivajs/core/store`. The facade is owned by the app instance.

## 2. Instance scoping (fixes the current architecture)

- `createCacheDriver(config)` returns a driver; the app instance owns it.
- No `initCache/getCache` module singletons. Access is `app.cache` or a provider.
- Two apps in one process have independent caches and namespaces.
- Tests create a memory driver per app.

## 3. Store contract

```ts
interface StoreDriver {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string, ttlMs?: number): Promise<void>;
  delete(key: string): Promise<boolean>;
  has(key: string): Promise<boolean>;
  clear(): Promise<void>;
  keys(prefix?: string): AsyncIterable<string>;
  getMany?(keys: string[]): Promise<Array<string | undefined>>;
  setMany?(entries: Array<[string, string, number?]>): Promise<void>;
  increment?(key: string, by: number): Promise<number>;
  disconnect?(): Promise<void>;
}
```

Batch and increment are optional but required for production drivers (rate limits, counters).

## 4. Facade

```ts
await cache.get<T>(key);
await cache.set(key, value, { ttl: 60_000, tags: ["posts"] });
await cache.invalidateTags("posts");
await cache.remember(key, ttl, () => load());
await cache.wrap(key, ttl, () => load()); // single-flight
```

- Tenant prefix applied from the runtime scope, not by the caller.
- Key encoding: `{prefix}:{tenant?}:cache:{key}` (documented, escaped).
- Values: memory driver stores values directly; external drivers serialize with a versioned codec (dates preserved, cycles rejected).
- Tag index writes are atomic where the driver supports it; otherwise documented as best-effort with a repair command.

## 5. Stampede control

`wrap` uses a per-process in-flight map plus an optional distributed lock when the driver supports it. SWR serves stale while refreshing with a bounded grace.

## 6. Rate limiting

Uses the same store when configured (fixed window or sliding window), so limits hold across processes. In-memory default is documented as single-process.

## 7. Invalidation

- TTL is the default.
- Tag invalidation for grouped keys.
- Explicit delete on writes (`post.updated` → invalidate `posts`).
- Events can trigger invalidation in a queued listener.

## 8. Drivers

| Driver      | Use                        | Notes            |
| ----------- | -------------------------- | ---------------- |
| memory      | dev/test, default          | no serialization |
| file/sqlite | single-process persistence | dev              |
| redis       | production shared          | peer dependency  |
| postgres    | production without Redis   | uses the app DB  |

## 9. Rules

- No module-global cache.
- No JSON round-trip for memory.
- No unbounded tag index.
- No cache access without tenant qualification when the app is multi-tenant.
- Cache keys are constants or helpers, never scattered template strings.

## 10. Testing

- Fake clock for TTL.
- Isolation test: two apps, same key, different values.
- Driver contract suite runs against every driver (memory always, external when available).
