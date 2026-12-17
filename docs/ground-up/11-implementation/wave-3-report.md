# Wave 3 report

> Cache/KV isolation · storage hardening · auth consolidation · events runtime.
> Date 2026-12-11. Gate: green.

## Agents

| Agent | Scope                 | Result                                                                      |
| ----- | --------------------- | --------------------------------------------------------------------------- |
| C3    | `core` store/cache/kv | Instance-scoped cache/KV, native memory driver, complete driver contract    |
| S3    | `storage`             | Guards on every operation, lazy closable adapters, recording off by default |
| A3    | `auth`                | One precedence, engine types removed from the barrel, app-scoped registry   |
| E3    | `events`              | Instance-scoped bus, queued listeners via jobs, one retry policy            |

## What landed

### Cache/KV (C3)

- `StoreDriver` is generic and gains `getMany`/`setMany`/`increment`/`disconnect`/`keys(prefix)`.
- New native memory driver stores raw values (no JSON); the versioned codec lives in the Keyv adapter and still decodes legacy entries.
- `createCache`/`createKv` instance constructors; `getCache`/`getKv` kept as deprecated ambient accessors.
- Tag index serialized per tag, pruned, batch writes where supported.
- Core: **272 pass / 0 fail** (baseline 246), typecheck green.

### Storage (S3)

- `assertSafeKey` + `assertWithinScope` on input **and** returned keys for every verb.
- Lazy adapter creation, `Disk.close()`, `StorageValue.dispose()` async, recording opt-in.
- Storage: **47 pass / 0 fail**, typecheck green.

### Auth (A3)

- One `decide()` precedence shared by middleware, policy dispatch and the HTTP checker.
- `AuthInstance` replaces `BetterAuthInstance`; `buildBetterAuthOptions` no longer public; the client handle is Kwiva-owned.
- App-scoped policy registry via `AppContext.state` with a deprecated global fallback.
- `auth.authorization.policies` is now applied.
- Auth: **131 pass / 0 fail**, typecheck green.

### Events (E3)

- `createEventsRuntime` with isolated buses; deprecated ambient accessors.
- Queued listeners dispatch through the jobs driver when installed, otherwise one in-process attempt with a warning.
- Core `retryDelay` replaces the local retry implementation; the transaction hook is installable.
- Events: **73 pass / 0 fail**.

## Integration work (integrator)

- Renamed `BetterAuthInstance` → `AuthInstance` in `testing/boot/{boot-app-root,runtimes}.ts`
  and the three example files.
- Regenerated the barrel snapshot: exactly the expected deltas
  (auth −`BetterAuthInstance` −`buildBetterAuthOptions` +`AuthInstance`;
  core +`createCache` +`createKv`; events +`EventsRuntime` +`EventsRuntimeOptions` +`createEventsRuntime`).
- Regenerated `docs/framework/api-reference.md`.

## Gate

`KWIVA_WORKSPACE_CONCURRENCY=4 bun run ci` → **all stages passed**.

## Public API changes

- `@kwivajs/core`: `createCache`, `createKv`; generic `StoreDriver`; `CacheConfig.tenant`,
  `KvConfig.tenant`; `Kv.increment`.
- `@kwivajs/storage`: `StorageAdapter.close?`, `Disk.close`, async `dispose`, lazy adapter source,
  `record` defaults to false.
- `@kwivajs/auth`: `AuthInstance` replaces `BetterAuthInstance`; `buildBetterAuthOptions` removed
  from the barrel; narrower `SessionClient`.
- `@kwivajs/events`: `createEventsRuntime`, `EventsRuntime`, `EventsRuntimeOptions`,
  `EventBus.installTransactionHook`.

## Debt closed / moved

- TD-04 (storage guards): closed.
- TD-14 (process globals): substantially reduced for cache, KV and policies; ambient
  deprecated accessors remain.
- TD-16 (background duplication): events no longer owns a retry loop; jobs runtime still needs its redesign.
- Auth precedence duplication: closed.

## Remaining (Wave 4+)

- Jobs runtime: async queue contract, worker leases, instance ownership, outbox/failed registry.
- Migration generation: real diff, safe rollback.
- UI: one SSR pipeline.
- Client: instance scoping.
- Testing: stop being the boot seam (kernel owns boot; testing is a harness).
- CLI stubs and panel product completeness.
- Auto-REST: fix or remove.
