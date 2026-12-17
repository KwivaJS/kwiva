# Wave 4 report

> Jobs runtime · migration diff · one UI SSR pipeline · client scoping.
> Date 2026-12-13. Gate: green.

## Agents

| Agent | Scope                   | Result                                                               |
| ----- | ----------------------- | -------------------------------------------------------------------- |
| J4    | `jobs` + `jobs-pg-boss` | Async-native queue, leases, instance runtime, direct pg-boss adapter |
| M4    | `data/migrations`       | Real diff, unique names, all-or-nothing rollback                     |
| U4    | `ui`                    | One SSR pipeline + render fixes                                      |
| L4    | `client`                | Instance-scoped client + WS/form fixes                               |

Two sessions (J4, M4) were interrupted by `ECONNRESET`; both were resumed with the
exact typecheck errors and completed. No work was lost.

## What landed

### Jobs (J4)

- `QueueEngine` is async-native: `enqueue`, `lease`, `heartbeat`, `ack`, `fail`, `due`, `size`, `clear`, `has`.
- Worker leases with heartbeats; an expired lease is redelivered and attempts are recorded.
- `createJobRuntime` owns engine, worker and outbox; global seams are deprecated.
- One retry policy from core `retryDelay`.
- Failed registry and outbox are driver interfaces (memory + pg-boss database-backed).
- pg-boss adapter implements the async contract directly; `mirror.ts` and the deep `pg-boss/dist` import are removed.
- Jobs: **185 pass / 0 fail**; jobs-pg-boss: **23 pass / 0 fail**; both typecheck.

### Migrations (M4)

- `migrateGenerate` diffs the live schema: columns (add/drop/type/nullability), indexes,
  FKs, enum drift, search vector/index, pivot tables.
- Unique timestamp-based migration names.
- `migrateDown` preflights the entire batch (every migration provided and reversible)
  before executing any.
- Irreversible generated migrations carry a marker and no `down`.
- Fixed an invalid Postgres `DROP INDEX ... ON table`.
- Data: **240 pass / 0 fail**; typecheck and size budget green.

### UI (U4)

- `renderPage` is a deprecated alias over `renderRoute`: one pipeline.
- Staged headers applied to successful buffered and streamed documents.
- Head merging only from matched layouts; dead `notFound` node removed; island counts fixed.
- UI: **117 pass / 0 fail**; typecheck green.

### Client (L4)

- `createClient` instance API; the singleton is deprecated.
- WebSocket reconnect policy resolved inside `connectRoute`; dead header options removed;
  canonical effect dependencies.
- `useForm` normalizes errors once.
- Client: **49 pass / 0 fail**; typecheck green.

## Integration work (integrator)

- Barrel snapshot regenerated: exactly 13 additions (client `createClient`; jobs 7;
  jobs-pg-boss 6), no removals.
- `docs/framework/api-reference.md` regenerated.

## Gate

`KWIVA_WORKSPACE_CONCURRENCY=4 bun run ci` → **all stages passed**.

## Public API changes

- `@kwivajs/client`: `createClient`; `WebSocketConfig.headers` and `ConnectRouteOptions.headers` removed.
- `@kwivajs/jobs`: async `QueueEngine`, `FailOptions`, failed-registry factory, `queueMetricsAsync`.
- `@kwivajs/jobs-pg-boss`: `createPgBossQueue`, `createPgBossOutboxStore`, `createPgBossFailedRegistry`,
  `DatabaseLike`; `PgBossLike.send` removed; mirror APIs removed.
- `@kwivajs/data`: additive migration surface (`dropSearchable`, `primary`, live introspection,
  `migrateGenerate` options); no package-root additions.
- `@kwivajs/ui`: no removals (`renderPage` deprecated alias).

## Debt closed / moved

- TD-16 (background duplication): jobs is now one async, lease-based runtime; events already delegate to it.
- TD-38 (migration generation): closed; real diff with safe rollback.
- TD-19 (two SSR pipelines): closed.
- Client process singleton: reduced to a deprecated facade.
- TD-14 residue: deprecated ambient facades remain (cache/KV/storage/client/jobs/events).

## Remaining (Wave 5+)

- `@kwivajs/testing`: stop being the production boot seam (move orchestration fully into the kernel; testing becomes a harness).
- CLI: finish or remove stubs (`config:cache`, `panel:build`, `panel:doctor`).
- Auto-REST: fix or remove (it is now correct on the parser side, but the product decision remains).
- Panel/UI-kit product completeness.
- Reconcile `docs/framework` with the current code.
- Release gate: examples, migration guide, dry-run publish.

## Risks / notes

- Worker retries run in-process under one lease; a lost lease yields at-least-once delivery.
- The pg-boss adapter is tested against an injected double and a scripted DB handle, not a live database (PGlite is not resolvable there).
- Generated column drops are irreversible by design.
- The host remains shared; the benchmark was not re-run because Wave 4 does not change the HTTP path.
