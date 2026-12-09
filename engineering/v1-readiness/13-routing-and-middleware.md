# 13 — Routing and middleware architecture

**Spec baseline:** [`docs/framework/11-server.md`](../../docs/framework/11-server.md),
[`ADR-0007`](../../docs/framework/adr/ADR-0007-definecontroller-signatures.md),
[`ADR-0011`](../../docs/framework/adr/ADR-0011-elysia-http-engine.md)

## Routing

Kwiva delegates route storage and matching to Elysia (`server.ts:31`) and
registers routes through a shared method dispatcher
(`server/dispatch.ts:12-27`). Route definitions are compiled at boot
(`defineController` builder → `bindRouteIds` → `mountRoutes`) and carry:

- static/dynamic/wildcard paths, groups/prefixes (`controller/builder.ts:167-174`),
- named routes + URL generation (`routing/url.ts`, ADR-0017),
- route model binding (`pipeline/binding.ts`, after middleware before hooks),
- auto-REST from model IR (`server/rest.ts`),
- CORS synthetic OPTIONS routes (`server/mount.ts:52-72`).

The functionality gate `router-matcher.test.ts` verifies static-before-dynamic
precedence, splat handling and malformed encoding. 404 mapping is in
`registerPipeline` (`mount.ts:27-46`). There is no Kwiva-owned radix/trie router;
that is deliberate and consistent with the engine seal.

### Assessment

- **Correctness:** good; a single route dispatch home was a documented R1
  dedup target (`docs/r1-r2-r3.md:206`).
- **Performance:** Elysia's router is used, but its compiled validation/AOT
  benefit is not (`mount.ts:93-95`). Kwiva pays for the router and rebuilds its
  own lifecycle on top.
- **DX:** derived route ids are `Controller.verbN` unless a `name` is supplied;
  many GET routes in one controller collide at boot with a clear error. The
  benchmark harness hit this immediately — a real first-use friction.

## Middleware

`defineMiddleware(async (ctx, next) => …)` returns `{ step, preflight? }`
(`middleware/define-middleware.ts:17-26`). String refs resolve at boot through
`middlewareGroups` (`server/boot.ts:47-56`); macros expand at boot too.

`runMiddleware` (`pipeline/before-handle.ts:39-59`) executes steps sequentially
with `await`; `next()` sets `continued = true`, merges an optional extension via
`Object.assign(ctx, extended)` and returns a `CONTINUE` symbol. Returning a
`Response` short-circuits with staged headers applied; never calling `next()`
halts with **no response** (documented behavior). Post-`next()` logic is
explicitly unsupported — use `afterHandle`.

Ordering contract (code comments `:81-105`):

```
middleware → route model binding → contract.authorize → permission
→ route.beforeHandle hooks → resolvers → handler
```

CORS, CSRF and rate limiting are built in (`middleware/{cors,csrf,rate-limit}.ts`).
Response headers are staged on a WeakMap keyed by ctx and applied by
`applyHeaders` on results, hooks and error responses (decision log 12.18);
multi-value `Set-Cookie`-style merging is **not yet implemented**.

### Assessment

- Semantics are coherent and documented; boot-time ref resolution is right.
- Per-request cost: sequential awaits, `CONTINUE` allocation-free but looped,
  `Object.assign` on extension, `applyHeaders` Response clone.
- Missing: precomposed chain at boot (R-06), multi-value response headers (P2),
  a documented "why no post-next" example.

## Recommendations

### R-06 — precompute route-level work at boot (P1)

Full record in [19-v1-feature-recommendations.md](19-v1-feature-recommendations.md).
Prepare per route at boot: middleware step array, parsed schema objects, resolved
resolver list, header policy. Keep the ordering contract byte-for-byte; verify
with `pipeline/lifecycle.test.ts` and `routing-depth.test.ts` before and after.

### R-07 — reduce per-request allocations (P1)

`buildCtx` (`pipeline/context.ts:268-334`) allocates records, a `Set` and ~10
closures per request; `createContext` allocates an unused `Response` and UUID;
headers/cookies are parsed 2–3×. Memoize on the request/stash and drop the
placeholder. Benchmark before/after (H-1/H-2/H-4 in
[10-performance-analysis.md](10-performance-analysis.md)).

### Naming routes (P2)

Require or derive stable names (`Controller.getPing` instead of
`Controller.get1`) and reject collisions with a message that suggests `name`.
This is a small DX fix discovered by actual use.

### Multi-value response headers (P2)

`applyHeaders` uses `Headers.set`, so repeated `Set-Cookie` values overwrite.
Document the limitation for v1 and add `append` semantics in a minor release.

## Cross-references

- [09-runtime-architecture.md](09-runtime-architecture.md)
- [14-validation-and-serialization.md](14-validation-and-serialization.md)
