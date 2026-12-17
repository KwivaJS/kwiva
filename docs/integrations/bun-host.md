# Long-lived Bun host platform integration plan

This plan is for framework maintainers adding deployment support for
long-lived Bun runtimes to Kwiva. Railway is the reference host; the seams and
waves described here apply to any host that runs a Bun process in a container,
listens on an injected port, and stays alive between requests.

The target shape is one Kwiva application running in two modes from the same
source tree:

- **Development:** Bun runs the source directly. `bun run dev` boots through
  the shared boot seam (ADR-0024) with PGLite or a local Postgres, the Bun.SQL
  dialect, and `import.meta.main`.
- **Production:** the same source runs under Bun in a container. The app reads
  `PORT`, binds `0.0.0.0`, and serves through `AppServer.start()` — no fetch
  shim, no Worker bundle, and no runtime dialect swap. Postgres, Redis, and
  file storage are external services supplied by the host.

The CLI surface is `kwiva deploy:*` for every deployment action. The
provider-specific entry is `kwiva deploy:railway`, with `kwiva deploy:build`,
`kwiva deploy:migrate`, and the other engine-neutral commands underneath it.

This document mirrors `docs/integrations/vercel.md`,
`docs/integrations/cloudflare.md`, and `docs/integrations/neon.md`. Those plans
target short-lived invocation runtimes; this one targets a process that lives
for the lifetime of a deployment. The resulting difference is the subject of
the Runtime seam audit below: the runtime is nearly free, so the work moves to
state discipline, health, migrations, and scheduled work.

Kwiva Cloud is the control plane above this engine. A user deploys **to Kwiva
Cloud**, and Cloud selects the `bun-host` compute engine with a Railway adapter
underneath. See "How this fits into Kwiva Cloud" for the ownership split and
the additive changes required in the Cloud plans.

## Scope and non-scope

**In scope**

- A generic long-lived-Bun-host engine and its Railway reference adapter.
- `PORT` and hostname binding in `@kwivajs/http`; `/health/live` and
  `/health/ready`; a production start entry.
- A container artifact: generated `Dockerfile`, host config
  (`railway.json`/`railway.toml`), and the hashed client asset manifest.
- Pooled and unpooled Postgres URLs, pre-deploy migrations, and Postgres FTS.
- Redis cache/KV and an explicit replica-state policy; the opt-in
  `@kwivajs/jobs-pg-boss` engine; in-process Croner scheduling alongside host
  cron services.
- Local disk storage on a volume and the S3-compatible disk for multi-replica
  deployments; streamable HTTP MCP and native WebSockets.
- `kwiva deploy:*` commands, Kwiva Cloud capability wiring, generated config,
  previews, secrets, domains, logs, health checks, and rollback.
- A concrete help-desk walkthrough with `examples/todo-app-m4-m7` as the
  executable interim check.
- ADRs, engine seals, graph checks, barrel snapshots, gates, changesets, and
  doc amendments.

**Out of scope**

- A fetch-handler shim or a Worker/bundle target. The server already listens.
- PGLite as a production driver. A volume-backed PGLite process loses the
  zero-downtime guarantee (see the healthcheck note in Source basis) and cannot
  serve more than one replica.
- An additional SQL dialect. Production Postgres uses the sealed Bun.SQL dialect
  (`packages/data/src/dialect/bun-sql.ts`).
- An additional storage, cache, search, queue, or MCP engine. Existing `@kwivajs/*`
  seams and opt-in provider packages cover each concern.
- An `@kwivajs/railway` package in the first waves. Ownership is decided
  below; a provider package is ADR-gated if a host SDK is ever needed.
- Provider-native identity, edge WAF, or database products replacing Kwiva
  auth, Cloudflare edge policy, or `@kwivajs/data`.
- Automatic schema rollback, down migrations during deploy, and committing
  live-provider credentials or generated secrets.
- Building `@kwivajs/panel`, `@kwivajs/ui-kit`, or the AI builder in these waves.

| Field                  | Value                                                                                                 |
| ---------------------- | ----------------------------------------------------------------------------------------------------- |
| Status                 | Proposed                                                                                              |
| Research date          | 2026-11-25                                                                                            |
| Source of truth        | Railway docs linked below, `docs/research/08-bun.md`, and the repository paths cited in Source basis  |
| Related execution plan | `docs/r1-r2-r3.md`                                                                                    |
| Related provider plans | `docs/integrations/neon.md`, `cloudflare.md`, `vercel.md`                                             |
| Related Cloud plans    | `docs/features/cloud.md`, `docs/features/cloud-platform-integrations.md`                              |
| Sequence               | Independent of the Neon dialect seam; depends on the `@kwivajs/deploy` ADR for the Cloud wiring in B6 |
| Gate model             | ADR-gated, like the R3 new-engine track                                                               |
| CLI prefix             | `kwiva deploy:*`; reference command `kwiva deploy:railway`                                            |

## Source basis

Verified from current provider documentation:

- [Deploy a Bun app on Railway](https://railway.com/guides/bun) — the
  recommended path is a `Dockerfile` based on `oven/bun`. Nixpacks is in
  maintenance mode.
- [Bun's Railway deployment guide](https://bun.com/guides/deployment/railway) —
  confirms the Bun container path and the optional Railway Postgres database.
- [Healthchecks](https://docs.railway.com/deployments/healthchecks) — Railway
  waits for a `2xx` on the configured path before switching traffic; the check
  is deploy-time only, not continuous. Railway injects `PORT`, uses it for the
  healthcheck, and sends the probe from hostname `healthcheck.railway.app`.
  A service with an attached volume cannot deploy with zero downtime.
- [Application failed to respond](https://docs.railway.com/networking/troubleshooting/application-failed-to-respond)
  — the app must bind `0.0.0.0` and listen on the injected `PORT`.
- [PostgreSQL connection pooling](https://docs.railway.com/databases/postgresql-pgbouncer)
  — transaction mode is the default and does not support `LISTEN`/`NOTIFY`,
  advisory locks, or session-persistent `SET`. Use `DATABASE_UNPOOLED_URL` for
  migrations and other session-scoped operations.
- [Cron jobs](https://docs.railway.com/cron-jobs) — cron services run a command
  on a crontab expression, must exit when done, require runs at least five
  minutes apart, and are scheduled in UTC. A still-active run skips the next
  scheduled run.
- [Choosing between cron, workers, and queues](https://docs.railway.com/guides/cron-workers-queues)
  — Redis is the host's shared-state service for queues between workers.
- [Volumes](https://docs.railway.com/volumes) — a volume mounts at a path in
  the container and exposes `RAILWAY_VOLUME_NAME` and
  `RAILWAY_VOLUME_MOUNT_PATH`.
- [Private networking](https://docs.railway.com/networking/private-networking)
  and [Infrastructure as Code](https://docs.railway.com/infrastructure-as-code/reference)
  — services in a project reach each other privately; service config can be
  generated as code.

Verified in this repository:

- `AppServer.start(port)` calls `elysia.listen(port)` with no hostname option;
  the default port is `3000` (`packages/http/src/server/server.ts:32,42-44`).
  No `process.env.PORT` read exists anywhere under `packages/`.
- No `/health/live` or `/health/ready` route exists; the only `/health` path
  is a test fixture (`packages/http/src/pipeline/routing-depth.test.ts:116`).
- There is no production start command: `kwiva dev` and the example's
  `import.meta.main` block are the only listeners
  (`packages/cli/src/commands/index.ts:163`,
  `examples/todo-app-m4-m7/src/bootstrap/server.ts:236`).
- No `Dockerfile` exists in the repository.
- `kwiva build` emits a client bundle and route tree only
  (`packages/cli/src/commands/build.ts:12-28`).
- Migration commands already exist: `kwiva migrate`, `migrate:status`,
  `migrate:down`, and `migrate:generate`
  (`packages/cli/src/commands/index.ts:131-138`).
- The jobs config validates `driver: "memory"` only
  (`packages/jobs/src/config/jobs-config.ts:30,57`); the durable opt-in engine
  is `@kwivajs/jobs-pg-boss` (`packages/jobs-pg-boss/src/engine.ts:249`).
- Store drivers are `memory`, `file`, `sqlite`, `redis`, and `postgres`
  (`packages/core/src/store/types.ts:12`); `@kwivajs/store-redis` registers
  `redis-direct` (per `docs/features/cloud-platform-integrations.md:111-112`).
- Storage drivers are `local`, `memory`, `s3`, `gcs`, `azure`, and
  `vercel-blob` (`packages/storage/src/storage/files-adapter.ts:35-52`).
- `AppServer.handle(request)` is the web-standard entry
  (`packages/http/src/server/server.ts:57`); dev and production share the same
  Elysia instance.
- Auth accepts `trustProxy` as a boolean or non-negative integer and otherwise
  ignores forwarded IP headers
  (`packages/auth/src/config/auth-config.ts:100-107,246-250`).
- The data package has no `LISTEN`/`NOTIFY` or advisory-lock calls today, so
  transaction pooling is compatible with current migrations.
- The help-desk plan specifies a custom composition root with
  `createHelpdeskServer()` and `startHelpdeskServer()` and no use of `withApp`
  (`docs/example/help-desk.md:296-314`).

Spikes to close in B0, each with an exit criterion so no later wave rests on
an assumption:

- `elysia.listen()` hostname default. Exit: a probe container binds on a
  Railway-style injected port and answers through the proxy; the fix in B1
  sets the hostname explicitly rather than relying on a default.
- Postgres pool mode and migration connection. Exit: `kwiva migrate` succeeds
  against `DATABASE_UNPOOLED_URL` while the app queries through
  `DATABASE_URL`; a transaction-mode probe confirms no session feature is
  used.
- Volume deployment behavior. Exit: measured deploy of a volume-backed
  service, recorded as the reason production data stays in Postgres and the
  object store, not on the volume.
- WebSocket upgrades through the host proxy. Exit: a probe answers an upgrade
  over the public hostname; if it fails, B5 documents the SSE fallback and the
  external realtime path rather than silently accepting a broken route.
- Healthcheck hostname. Exit: the health route answers when `Host` is
  `healthcheck.railway.app`; B1 adds a regression test for that header.

## What a long-lived Bun host is

Railway is a container host. A service is a process that listens on a port and
stays up until it is replaced. The primitives this plan uses are:

| Primitive                      | Role for a Kwiva app                                                  |
| ------------------------------ | --------------------------------------------------------------------- |
| Services and Dockerfile builds | One long-lived Bun process per service; immutable image per deploy    |
| `PORT` injection and proxy     | The app listens on the injected port at `0.0.0.0`                     |
| Healthchecks                   | Deploy-time gate for zero-downtime activation                         |
| Postgres plugin and PgBouncer  | Pooled runtime URL, unpooled URL for migrations                       |
| Redis plugin                   | Shared cache, KV, and queue state across replicas                     |
| Volumes and object storage     | Local disk for single-replica apps; S3-compatible storage for scale   |
| Private networking             | App, database, Redis, and workers reach each other without public IPs |
| Cron services                  | Run-and-exit tasks on a UTC crontab                                   |
| PR environments                | Isolated services, variables, and data per pull request               |
| Log drain and custom domains   | Runtime logs and TLS-terminated hostnames                             |

The generic engine needs only four of these: a port contract, a health
contract, an external-state contract, and an artifact contract. Everything
else is a provider adapter behind `kwiva deploy:*`.

## Why this is platform integration

A Kwiva app imports only `@kwivajs/*`. The host touches six framework seams at
once, so host-specific work belongs behind the framework boundary:

| Host concern | Kwiva seam                                | Work                                                       |
| ------------ | ----------------------------------------- | ---------------------------------------------------------- |
| HTTP entry   | `AppServer.start()` / `handle()`          | Add `PORT` and hostname binding; keep `handle()` untouched |
| Runtime      | Bun + Bun.SQL dialect                     | No change; container keeps the dev runtime                 |
| State        | Keyv store drivers, session stores        | Replica policy and Redis validation                        |
| Files        | `@kwivajs/storage` `local` and `s3` disks | Volume path mapping and asset manifest                     |
| Work         | `@kwivajs/jobs`, Croner, `QueueEngine`    | Host cron boundary and opt-in durable engine               |
| Trust        | Kwiva auth and `@kwivajs/core` logger     | Proxy trust, secrets, health hostname, correlation ids     |

The practical consequence: unlike Vercel or Worker plans, there is no bundle
to prove equivalent. Parity is between two ways of _starting the same process_,
so the tests focus on startup configuration and dependency wiring instead of a
fetch shim.

## How this fits into Kwiva Cloud

Kwiva Cloud is the control plane; a long-lived Bun host is a compute engine
that Cloud can select. A user deploys to Kwiva Cloud through the Cloud project,
environment, and deployment model in `docs/features/cloud.md` §4.1. Cloud
stores the artifact, the plan, the secrets, and the deployment history. The
bun-host engine turns that plan into a running process on the selected host.
The host is an implementation detail of the engine, not a new top-level
product.

The layering is:

```text
Kwiva Cloud project + environment
  -> deployment plan with runtime "bun-host"
  -> host adapter (Railway reference)
       -> generated Dockerfile + host config + asset manifest
       -> external services: Postgres, Redis, object storage
```

Consequences for the locked decisions in
`docs/features/cloud-platform-integrations.md`:

- **D1 and D3 stay unchanged.** Those decisions govern serverless Vercel
  compute. This engine is a different topology, not a replacement, and it
  keeps Bun.SQL as the runtime dialect.
- **D2 stays unchanged.** When a Cloud deployment fronted by Cloudflare uses
  a bun host, Cloudflare remains the edge-policy owner and the bun host is a
  hardened origin. Host-level domains and TLS are acceptable only for
  deployments without a Cloudflare edge.
- **D4 stays unchanged.** Queue adapters remain config-selected. In-process
  Croner is the bun-host default; `@kwivajs/jobs-pg-boss` or a Redis-backed
  engine is the multi-replica option.
- **D7 stays satisfied.** ADR-0025 resolved the conflict; this engine draws
  from ADR-0110 through ADR-0119 and no number is hard-coded in code.
- The capability registry and `ProviderComposition` gain an additive runtime
  value, `"bun-host"`, and a "Bun host" topology preset. B6 carries those
  amendments; until then this document is the source of truth for the engine.

The managed compute host is also the substrate for the Kwiva Cloud control
plane itself. The control plane runs as a long-lived Bun service with its own
managed data project, separate from customer app data. Every deployed app gets
an automatic `*.k.app` hostname from a wildcard router service; the router
resolves `Host` through a registry in the control-plane data project and
proxies to the app's private service endpoint. Two additive topologies are
offered: `railway-standalone` (host-level TLS and firewall) and
`railway-cloudflare` (edge policy owner, hardened origin). They are presented
to end users as Standard and Edge-protected in `docs/features/kwiva-cloud.md`.
That document is engine-agnostic and must not name providers.

Ownership is split so no package becomes a god package:

| Concern                              | Owner                                            |
| ------------------------------------ | ------------------------------------------------ |
| Deployment records, artifacts, plans | `@kwivajs/deploy` (ADR-gated, engine-free)       |
| `PORT`, hostname, health endpoints   | `@kwivajs/http`                                  |
| `kwiva deploy:*` commands            | `@kwivajs/cli`, thin delegation                  |
| Host config generation and preflight | `@kwivajs/cli` in B1–B5; `@kwivajs/deploy` in B6 |
| Cloud composition, secrets, audit    | `@kwivajs/cloud`                                 |
| Provider API calls                   | none in the first waves; host CLI only           |
| Database, cache, storage, MCP        | their existing `@kwivajs/*` owners               |

No `@kwivajs/railway` package lands in these waves. Railway-specific facts live
in generated config and docs, not in a package. If a later wave needs a
Railway SDK, a provider package and an engine-seal entry are ADR-gated.

The user-facing workflow is unchanged: the developer connects a repository,
selects an environment, and deploys. Cloud decides that the environment uses
the `bun-host` engine and the Railway adapter. The same operations exist
locally through `kwiva deploy:*`, so a developer can reproduce a Cloud
deployment from a terminal before handing it to the control plane.

## Runtime and deployment shape

### Development

```text
bun run dev
  -> src/index.ts (import.meta.main)
  -> shared boot seam (ADR-0024) or the app's composition root
  -> loadAppConfig("src/config", root, env())
  -> createServer().start(port)
  -> PGLite driver or local Postgres via Bun.SQL
  -> memory/file cache and KV, local disk storage
  -> stdio MCP optional
```

### Production

```text
kwiva deploy:build
  1. preflight host env, replica count, and driver choices
  2. load and validate all config sections
  3. kwiva build -> dist/client/** plus KWIVA_ASSET_MANIFEST
  4. generate Dockerfile, host config, and start command
  5. write a deployment report with route count and artifact digest

kwiva deploy:migrate
  -> kwiva migrate against DATABASE_UNPOOLED_URL (pre-deploy)

kwiva deploy:railway
  -> plan -> build -> migrate -> host deploy -> healthcheck -> activate

container start
  -> PORT from the host
  -> server.start(PORT, { hostname: "0.0.0.0" })
  -> Postgres via pooled DATABASE_URL (Bun.SQL)
  -> cache/KV via Redis when replicas > 1
  -> files via the volume `local` disk or the `s3` disk
  -> MCP at /mcp with bearer auth, mounted explicitly
  -> /health/live and /health/ready
```

### Why no bundle target is needed

The production process runs the same TypeScript source Bun runs in dev. The
container installs dependencies with the committed lockfile and starts the
app; there is no second router, no fetch shim, and no runtime-specific export
condition. Dev/prod parity is therefore a startup-contract test: same config
sections, same composition root, same route manifest, same MCP tools.

### Processes, replicas, and state

A single replica keeps the full Kwiva default stack honest: in-process jobs,
Croner, memory cache, and signed-cookie sessions all work. Scaling to more
than one replica changes the contract:

- Memory and file store drivers diverge per replica. Use Redis or Postgres.
- In-process job queues and Croner duplicate work per replica. Use a durable
  engine and elect one scheduler.
- A volume attaches to one service; multiple replicas cannot share it. Use
  the `s3` disk for files.

The preflight fails a multi-replica deployment that still relies on those
single-process defaults. This is the central state rule of this plan.

## Runtime seam audit

| Concern    | Current Kwiva seam                          | Host requirement                     | Work                                                      |
| ---------- | ------------------------------------------- | ------------------------------------ | --------------------------------------------------------- |
| HTTP       | `createServer()` / `AppServer.start(port)`  | Listen on injected `PORT`, `0.0.0.0` | Add hostname option; read `PORT` at the start entry       |
| Config     | `loadAppConfig()` / `applyConfigSections()` | Env-injected, validated at build     | Host preflight in `kwiva deploy:build`                    |
| Database   | `driver` pglite/postgres, Bun.SQL dialect   | Pooled external Postgres             | Force `postgres`; split pooled/unpooled URLs              |
| Migrations | `@kwivajs/data` runner, `kwiva migrate`     | Pre-deploy, never at boot            | Separate command and CI step over the unpooled URL        |
| Cache      | Keyv memory/file/sqlite/redis/postgres      | Shared state across replicas         | Fail closed on local drivers when replicas > 1            |
| KV         | same Keyv seam                              | Shared, namespaced                   | Per-environment namespace                                 |
| Search     | Postgres FTS in `@kwivajs/data`             | Same database                        | FTS indexes in migrations; no boot DDL                    |
| Storage    | `local`, `s3`, and other sealed disks       | Volume or object storage             | Map volume path; prefer `s3` for multiple replicas        |
| Assets     | `assetUrl()` + `KWIVA_ASSET_MANIFEST`       | Static files in the image            | Emit manifest beside the client bundle                    |
| Jobs       | memory queue + Croner                       | Durable or single-replica            | Opt-in queue engine; host cron for run-and-exit tasks     |
| Events     | `sync` / `queued` in-process                | Request-scoped by default            | Document the boundary; external bus for durable work      |
| Realtime   | Elysia `.ws()` over Bun native WS           | Proxy must allow upgrades            | Spike B0; SSE fallback documented if it fails             |
| Auth       | Kwiva sessions, policies, gates             | Behind host proxy                    | Configure `trustProxy`; keep Kwiva as authority           |
| Mail       | `@kwivajs/mail` and providers               | Outbound SMTP or HTTP                | Prefer HTTP transport; verify SMTP egress in B0           |
| MCP        | `createMcpFetch`, streamable HTTP           | Always-on process                    | Mount manually with bearer auth                           |
| Health     | no endpoints today                          | Deploy-time `2xx` gate               | Add `/health/live` and `/health/ready` in `@kwivajs/http` |
| Logging    | `@kwivajs/core` evlog logger                | Host log drain                       | Attach request and deployment ids; no ad-hoc console      |
| CLI        | `kwiva dev`, `build`, `migrate`, `doctor`   | Reproducible deploy operations       | `kwiva deploy:*` commands delegating to the engine        |

## Gap register

Every verified blocker has a concrete fix, an owning wave, and a gate. No
wave starts with a gap in an earlier row unresolved.

| Gap                                        | Fix                                                                         | Wave | Gate                                                     |
| ------------------------------------------ | --------------------------------------------------------------------------- | ---- | -------------------------------------------------------- |
| `PORT` is never read                       | Start entry passes `process.env.PORT` to `server.start()`                   | B1   | Probe container answers on the injected port             |
| Hostname is not configurable               | Add `ServerOptions.hostname`; start with `0.0.0.0`                          | B1   | Bind probe and parity test                               |
| No health endpoints                        | `@kwivajs/http` exports `/health/live` and `/health/ready`                  | B1   | Both return `2xx`; ready reports dependency status       |
| Healthcheck hostname may be rejected       | Health route accepts `healthcheck.railway.app`                              | B1   | Regression test with that `Host` header                  |
| No production start command                | `kwiva start` calls the app's exported start function through the boot seam | B1   | Start a built container with no dev server               |
| No container artifact                      | Generate `Dockerfile` + host config from the deploy plan                    | B2   | Image builds from a clean checkout; no secret in image   |
| Client assets are not wired in production  | Emit `KWIVA_ASSET_MANIFEST` beside `dist/client`                            | B2   | Hashed asset resolves with no 404                        |
| Migrations would run at boot or via pooler | `kwiva deploy:migrate` through the unpooled URL before activation           | B3   | Migration log shows unpooled URL; no DDL at boot         |
| PgBouncer transaction mode limits          | Runtime pooler URL; unpooled URL for session operations                     | B3   | Contract test against both URLs                          |
| Memory cache/KV diverges across replicas   | Redis driver or single-replica policy; preflight fails unsafe configs       | B4   | Cross-replica visibility test; preflight negative test   |
| In-process jobs duplicate across replicas  | Opt-in durable engine; one scheduler replica                                | B4   | Duplicate-dispatch test with two replicas                |
| Volume blocks zero-downtime deploys        | Postgres + object storage in prod; volume documented as single-replica      | B4   | Deploy measurement recorded in the checklist             |
| WS upgrades through proxy unproven         | B0 probe; SSE fallback and explicit realtime mode                           | B5   | Upgrade probe or a documented build-time failure         |
| MCP mount and bearer auth not wired        | Mount `createMcpFetch` in the composition root                              | B5   | `tools/list` succeeds; 401 without a token               |
| Proxy IP headers untrusted                 | Configure `auth.trustProxy` for the deployed proxy hop                      | B5   | Rate-limit test uses the forwarded client IP             |
| No Cloud wiring for the engine             | Add `bun-host` runtime and topology preset                                  | B6   | Cloud plan and capability registry match shipped surface |

## Database contract

### URL split

| Variable                               | Used by                           | Notes                                            |
| -------------------------------------- | --------------------------------- | ------------------------------------------------ |
| `DATABASE_URL`                         | Runtime queries and search        | Pooled URL from the host pooler, private network |
| `DATABASE_UNPOOLED_URL`                | Migrations and session operations | Dedicated server connection, never used by app   |
| `PGHOST`, `PGPORT`, `PGDATABASE`, etc. | Local dev fallback                | Prefer explicit URLs                             |

`src/config/database.ts` for a bun-host deployment:

```ts
export default {
  driver: "postgres",
  url: process.env.DATABASE_URL,
  pool: {
    max: 3,
    connectionTimeout: 5_000,
    idleTimeout: 10_000,
    maxLifetime: 30_000,
  },
};
```

Keep the per-process pool small. A modest number of replicas multiplied by a
large pool exhausts the database connection ceiling before the pooler does.

### Migrations

- `kwiva deploy:migrate` runs in CI as a pre-deploy step against
  `DATABASE_UNPOOLED_URL`, using the existing `kwiva migrate` command.
- Never run DDL from the container entry, from module top-level code, or
  during promotion. The start entry asserts that migrations are applied.
- Use expand/contract: add nullable columns and tables first, backfill,
  switch reads, switch writes, then remove old objects in a later release.
- The data package has no advisory-lock or `LISTEN`/`NOTIFY` calls; if either
  is added later, the pool mode decision must be revisited in an ADR.
- Rollback promotes the previous artifact only. Schema stays forward-only.

### Search

`search: { engine: "postgres", language: "english" }` shares the application
database. FTS indexes and generated `tsvector` columns live in migrations
owned by `@kwivajs/data`. No separate search service, secret, or network hop.

## Cache, KV, storage, MCP, and realtime

### Cache and KV

For a single replica, the existing defaults work. For more than one replica,
production config must resolve to a shared driver:

```ts
// src/config/cache.ts
export default {
  driver: "redis",
  url: process.env.CACHE_URL,
  namespace: `kwiva:${process.env.KWIVA_ENV ?? "production"}:cache`,
};

// src/config/kv.ts
export default {
  driver: "redis",
  url: process.env.KV_URL ?? process.env.CACHE_URL,
  namespace: `kwiva:${process.env.KWIVA_ENV ?? "production"}:kv`,
};
```

The `postgres` Keyv driver is an acceptable fallback when Redis isn't
provisioned, but it puts cache traffic on the application database. Preflight
warns for that case. `memory`, `file`, and `sqlite` fail a multi-replica
deployment because each process sees a different cache.

### Storage

Single-replica apps can use the `local` disk with a mounted volume:

```ts
export default {
  default: "uploads",
  disks: {
    uploads: {
      driver: "local",
      root: process.env.RAILWAY_VOLUME_MOUNT_PATH ?? "./storage/app",
      publicUrl: process.env.APP_URL,
    },
  },
};
```

Multi-replica apps use the sealed `s3` disk with the host's object storage.
The volume path stays a single-replica option because a volume attaches to one
service and a volume-backed deploy cannot activate with zero downtime.

Hashed client assets resolve through `assetUrl()` and the generated
`KWIVA_ASSET_MANIFEST`, so the container needs no app change when the bundle
changes.

### MCP

Mount `createMcpFetch()` from `@kwivajs/mcp` at `/mcp` in the custom composition
root; `withApp` does not mount it. Use `transport: "streamable"` with
`auth: "bearer"`. A long-lived process does not need session affinity, but
bearer auth keeps the deployment stateless and matches the Cloud inventory in
`cloud-platform-integrations.md` §6.6. Keep the bearer token in an
environment-scoped secret, distinct per environment.

### Realtime

Elysia `.ws()` uses Bun's native WebSocket support and runs on a long-lived
process. The B0 probe decides whether the host proxy passes upgrades. If it
doesn't, B5 adds an SSE transport for one-way streams and requires an explicit
realtime mode for any declared `.ws()` route; it never leaves a route that
works in dev but fails in production.

## Jobs, scheduled work, and events

The `memory` job driver and Croner are valid on a bun host because the process
doesn't disappear between requests. This is the advantage over the serverless
plans, and it is the default for a single replica.

For multiple replicas or work that must survive a restart:

- Configure the opt-in `@kwivajs/jobs-pg-boss` `QueueEngine` through the
  `setDefaultEngine()` seam, or a Redis-backed engine added after an ADR.
- Elect one scheduler replica so Croner doesn't fire duplicate jobs.
- Use idempotency keys for host-triggered work.

Host cron services are an alternative for run-and-exit tasks. They require a
five-minute minimum interval, run in UTC, and must close connections and exit;
an active run causes the next scheduled run to be skipped. The plan therefore
keeps in-process Croner for sub-five-minute schedules and offers host cron for
periodic maintenance commands such as backups.

Events stay request-scoped by default. `queued` events are in-process and are
not durable; anything that must outlive the process goes through the durable
queue seam.

## Auth, mail, security, and observability

- Kwiva remains the identity authority. Behind a host proxy, set
  `auth.trustProxy` to the exact number of trusted hops; without it,
  `@kwivajs/auth` ignores forwarded IP headers and rate limits collapse to a
  single proxy address.
- Give each environment its own session signing keys and MCP token. Never
  reuse production secrets in a preview.
- If a Cloudflare edge fronts the host, Cloudflare owns WAF, bot control, and
  rate limiting under D2; the bun host is a hardened origin. Otherwise use the
  host's origin controls and the built-in Kwiva middleware.
- Prefer an HTTP-based mail transport; verify outbound SMTP egress in B0
  before enabling it. Build reset and verification links from the canonical
  deployment URL, not a preview fallback.
- `/health/live` performs no dependency calls. `/health/ready` runs short
  timeouts against Postgres, Redis, and object storage, and returns non-2xx
  when a required dependency is unavailable. Railway uses the configured
  healthcheck path only at deploy time, so Cloud or an external uptime
  service owns continuous monitoring.
- All runtime logs go through the `@kwivajs/core` logger with request and
  deployment IDs. No ad-hoc `console.log` in framework runtime code.

## Build pipeline and CLI

```text
kwiva deploy:build
  1. preflightHostEnv(config, env)       -> fail on unsafe drivers or replicas
  2. loadAppConfig(root)                 -> validate every config section
  3. compose through the shared root     -> same route table as dev
  4. kwiva build                         -> dist/client + asset manifest
  5. generate Dockerfile and host config -> immutable artifact
  6. emit a build report                 -> route count, digest, env hash
```

The build is deterministic for a given commit and environment hash. The
report records bundle size and route count so regressions are visible before
deploy. No secret is written into the image or the generated config.

### `kwiva deploy:*` commands

The CLI stays thin: parse arguments, format output, delegate to the engine.
Provider-neutral commands take a `--host` flag with `railway` as the reference
value; `kwiva deploy:railway` is the reference entry that runs the full
sequence with review stops between plan, build, migrate, and deploy.

| Command                                | Owner          | Behaviour                                                |
| -------------------------------------- | -------------- | -------------------------------------------------------- |
| `kwiva deploy:init HOST`               | `@kwivajs/cli` | Scaffold the Dockerfile, host config, and config files   |
| `kwiva deploy:plan HOST`               | engine         | Print changes, migrations, and env diff without applying |
| `kwiva deploy:build HOST`              | engine         | Produce the image inputs and generated config            |
| `kwiva deploy:migrate HOST`            | `@kwivajs/cli` | Run `kwiva migrate` over the unpooled URL                |
| `kwiva deploy:env HOST --check`        | engine         | Fail on missing or unsafe config                         |
| `kwiva deploy:up HOST`                 | engine         | Deploy the prebuilt artifact through the host CLI        |
| `kwiva deploy:status HOST`             | engine         | Show service, environment, domains, and last deployment  |
| `kwiva deploy:logs HOST`               | engine         | Stream logs with correlation ids                         |
| `kwiva deploy:promote HOST DEPLOYMENT` | engine         | Activate an existing immutable deployment                |
| `kwiva deploy:rollback HOST`           | engine         | Promote the previous deployment; no DB change            |
| `kwiva deploy:railway`                 | `@kwivajs/cli` | Reference alias: plan → build → migrate → up             |
| `kwiva deploy:railway:preview NAME`    | `@kwivajs/cli` | Create an isolated PR environment                        |

Commands and APIs in this table are proposed surfaces for B1 through B6.

## Previews, secrets, domains, and rollback

Each preview gets isolated services and variables, its own Postgres database
or branch, a Redis namespace such as `kwiva:preview:<sha>:`, an object-storage
prefix, and distinct auth and MCP secrets. Migrations run before traffic is
routed. Preview data uses seeded fixtures, never a copy of production.

Secrets are environment-scoped and injected at runtime. No secret appears in
the Dockerfile, the generated config, the client bundle, or the repository.

Custom domains and TLS belong to the host for standalone deployments. In a
Cloud deployment with a Cloudflare edge, Cloudflare owns domains and TLS and
the origin accepts only edge traffic.

Rollback promotes the previous immutable deployment. It never runs a schema
downgrade. With a volume attached, the host cannot keep the old deployment
active during activation, so production deployments keep data outside the
container to preserve zero-downtime behavior.

## ADRs required before implementation

Numbering follows the ADR-0025 registry in
`docs/framework/adr/ADR-0025-adr-numbering-registry.md`: this plan owns
ADR-0110 through ADR-0119. Do not hard-code numbers in implementation code.

| Topic             | Decision needed                                                              |
| ----------------- | ---------------------------------------------------------------------------- |
| Bun host runtime  | Long-lived Bun container as a Cloud compute engine; dev/prod parity rule     |
| Engine ownership  | No provider package in B1–B5; `@kwivajs/deploy` owns neutral artifacts in B6 |
| Runtime contract  | `PORT` + hostname in `@kwivajs/http`; health endpoints as a framework seam   |
| Production data   | Pooled runtime URL, unpooled migration URL, no PGLite                        |
| State policy      | Redis or Postgres when replicas > 1; single-replica defaults documented      |
| Work              | Croner default; durable opt-in engine and one scheduler replica              |
| Realtime          | WS when the proxy allows it; SSE fallback otherwise                          |
| CLI               | `kwiva deploy:*` prefix; `kwiva deploy:railway` as reference alias           |
| Cloud composition | Additive `bun-host` runtime and topology preset                              |
| Secrets and trust | Per-environment secrets; `auth.trustProxy` set to the proxy hop count        |

## Phase B0 — spikes and ADRs

**Goal:** replace every spike in Source basis with a measured answer and lock
the ADRs.

### Changes

- Deploy a minimal Bun container that reads `PORT`, binds `0.0.0.0`, and
  answers a probe through the public hostname.
- Run `AppServer.handle()` and `AppServer.start()` against the same probes.
- Connect it to host Postgres with Bun.SQL through the pooled URL and run
  `kwiva migrate` through the unpooled URL.
- Probe WebSocket upgrade, healthcheck hostname, volume deploy behavior, and
  SMTP egress; record each result.
- Draw numbers from ADR-0110 through ADR-0119 and accept the ADR table above.

**Gates:** every spike has a recorded answer; no implementation wave depends
on an unverified assumption; ADRs accepted or explicitly deferred.

**Review stop B0:** show the probe code, measured results, and signed ADRs.

## Phase B1 — runtime contract: port, hostname, health, start

**Goal:** close the runtime gaps in the gap register.

### Changes

- Add `hostname` to `ServerOptions` and pass it to `elysia.listen()`
  (`packages/http/src/server/server.ts`). Keep `handle()` unchanged.
- Add `/health/live` and `/health/ready` to `@kwivajs/http`, mounted by the
  composition root in each app. Ready checks use short timeouts and report
  dependency status.
- Add `kwiva start`: load the app config, call the app's exported start
  function, read `PORT`, and install graceful `SIGTERM` handling so a deploy
  drains connections.
- Add the healthcheck-hostname regression test and the injected-port probe.

### Gates

- `bun run ci`; functionality suite.
- A container answers on an arbitrary injected port at `0.0.0.0`.
- Both health routes return `2xx`, and `/health/ready` fails when a required
  dependency is disabled.
- The health route answers with `Host: healthcheck.railway.app`.

**Changeset:** `minor` for `@kwivajs/http` and `@kwivajs/cli`.

**Review stop B1:** show the `ServerOptions` diff, health contract, and probe.

## Phase B2 — container artifact and build pipeline

**Goal:** one reproducible image per commit and environment.

### Changes

- Add `kwiva deploy:init`, `kwiva deploy:build`, and
  `kwiva deploy:env --check`. Generate a `Dockerfile` on `oven/bun`, host
  config, and a `.dockerignore`.
- Wire `kwiva build` output and `KWIVA_ASSET_MANIFEST` into the image.
- Add the deployment report with artifact digest, route count, and env hash.
- Add a build gate that rejects secrets, baked env files, and dev-only deps.

### Gates

- Image builds from a clean checkout and starts with no host-specific source
  edit.
- Generated config contains no secret value.
- Hashed assets resolve through `assetUrl()` with no 404.
- Dev/prod startup parity suite passes for config sections and routes.

**Changeset:** `minor` for `@kwivajs/cli`.

**Review stop B2:** show the generated files, image digest, and build report.

## Phase B3 — data plane and migrations

**Goal:** no DDL at boot and a pooled runtime path.

### Changes

- Add `preflightHostEnv` rules for `driver`, `DATABASE_URL`,
  `DATABASE_UNPOOLED_URL`, replica count, and driver safety.
- Add `kwiva deploy:migrate` as the pre-deploy step over the unpooled URL;
  record deployment SHA and environment in the migration report.
- Add FTS index checks in migrations and a real-host integration suite.
- Document pool sizing under replica scaling.

### Gates

- Migration runs against the unpooled URL; app queries use the pooled URL.
- No DDL during boot or promotion.
- FTS query parity between PGLite and host Postgres.
- Preflight fails on `driver: "pglite"` in production.

**Changeset:** `minor` for `@kwivajs/cli`; `minor` for `@kwivajs/data` only if the
migration runner gains a provider hook.

**Review stop B3:** show the URL wiring, migration report, and load test.

## Phase B4 — state, work, and previews

**Goal:** no instance-local state in a multi-replica deployment.

### Changes

- Map cache/KV config to Redis, add per-environment namespaces, and fail
  preflight on `memory`, `file`, or `sqlite` when replicas > 1.
- Add cross-replica cache visibility and tag-invalidation tests.
- Wire the opt-in `@kwivajs/jobs-pg-boss` engine and single-scheduler policy.
- Map storage to the volume `local` disk for one replica and the `s3` disk for
  many; add signed-URL and prefix tests.
- Implement `kwiva deploy:railway:preview` with isolated DB, namespace,
  storage prefix, and secrets.

### Gates

- Cache write in replica A is visible in replica B.
- Duplicate dispatch does not occur with two replicas.
- Preflight fails on unsafe drivers and missing secrets.
- Preview resources are isolated from production.

**Changeset:** `minor` for `@kwivajs/cli`; additive `minor` for the owning
package only if a contract changes.

**Review stop B4:** show state config, isolation tests, and replica results.

## Phase B5 — MCP, realtime, auth, mail, and observability

**Goal:** the full app surface works on the long-lived host.

### Changes

- Mount `createMcpFetch` at `/mcp` with bearer auth and register tools from
  `src/app/mcp/tools/`.
- Resolve the B0 WebSocket probe: mount native `.ws()` when the proxy allows
  it, otherwise add an SSE transport and fail the build on an undeclared WS
  route.
- Add canonical URL handling for cookies, CSRF, and mail links; configure
  `auth.trustProxy`; prefer an HTTP mail transport.
- Add correlation IDs to the evlog logger and host log drain guidance.

### Gates

- `tools/list` and `tools/call` succeed with a token; 401 without one.
- WS upgrade or SSE stream verified against the public hostname.
- Sign-in, reset, and verification work on a preview URL with canonical
  links.
- Logs contain correlation IDs and no ad-hoc console output.

**Changeset:** `minor` for `@kwivajs/cli`; additive `minor` for `@kwivajs/http` or
`@kwivajs/mcp` only if a mount contract changes.

**Review stop B5:** show MCP smoke, realtime trace, and auth flow evidence.

## Phase B6 — Cloud wiring, example, and release

**Goal:** prove the path and align the Cloud docs with the shipped engine.

### Changes

- Add the `bun-host` runtime to `ProviderComposition` and a "Bun host"
  topology preset in `docs/features/cloud.md` and
  `docs/features/cloud-platform-integrations.md`.
- Move host config generation and plan ownership to `@kwivajs/deploy` when that
  engine-free package lands; keep `kwiva deploy:*` commands thin.
- Deploy help-desk as the primary walkthrough and `examples/todo-app-m4-m7` as
  the interim executable check.
- Add CI: typecheck → package tests → `bun run ci` → `kwiva deploy:build` →
  preview deploy → smoke → promote.
- Add a rollback drill in preview and close or track every deferred item.

### Gates

- Pipeline green twice in succession.
- Rollback drill succeeds with no DB change.
- Cloud and integration docs match the shipped surface.
- All ADRs and open decisions have an owner.

**Changeset:** release cycle covering `@kwivajs/deploy`, `@kwivajs/cli`, and any
additively changed package.

**Review stop B6 / final:** full gate run, docs review, and example walkthrough.

## Example deployment — help-desk

This walkthrough is the primary reference. Commands and APIs are proposed
surfaces from B1 through B6. The application plan is
`docs/example/help-desk.md`. That app does not exist as code yet; until it
does, run the same checks against `examples/todo-app-m4-m7` and treat the
help-desk steps as the acceptance target.

### Topology

```text
help-desk on a long-lived Bun host
  src/bootstrap/*       custom composition root, createHelpdeskServer()
  src/config/*          plain config sections, no factories
  src/app/*             defineController / defineService / defineMcpTool
  client/               Eden Treaty typed client
  dist/client/**        hashed bundle + KWIVA_ASSET_MANIFEST
  Dockerfile            generated, Bun runtime, no secrets
  Postgres              pooled URL at runtime, unpooled URL for migrations
  Redis                 cache/KV namespaces and shared queue state
  object storage        attachments through the s3 disk
  Croner / host cron    schedules and run-and-exit tasks
```

### Add the deploy surface

```bash
bun add --dev @kwivajs/cli
```

### Add provider config

```ts
// src/config/deploy.ts
export default {
  host: "railway",
  runtime: "bun-host",
  health: { live: "/health/live", ready: "/health/ready" },
  replicas: 1,
  mcp: { path: "/mcp", auth: "bearer" },
};
```

### Change database, cache, storage, and search config

```ts
// src/config/database.ts
export default {
  driver: "postgres",
  url: process.env.DATABASE_URL,
  pool: { max: 3 },
};

// src/config/cache.ts
export default {
  driver: "redis",
  url: process.env.CACHE_URL,
  namespace: `kwiva:${process.env.KWIVA_ENV ?? "production"}:cache`,
};

// src/config/kv.ts
export default {
  driver: "redis",
  url: process.env.KV_URL ?? process.env.CACHE_URL,
  namespace: `kwiva:${process.env.KWIVA_ENV ?? "production"}:kv`,
};

// src/config/storage.ts
export default {
  default: "attachments",
  disks: {
    attachments: {
      driver: process.env.KWIVA_REPLICAS === "1" ? "local" : "s3",
      root: process.env.RAILWAY_VOLUME_MOUNT_PATH ?? "./storage/app",
    },
  },
};

// src/config/search.ts
export default { engine: "postgres", language: "english" };
```

### Make the example server host-aware

```ts
// src/bootstrap/server.ts
export function startHelpdeskServer(port: number): Promise<HelpdeskServer> {
  // Compose once, then listen on the injected port at 0.0.0.0.
  return createHelpdeskServer().then((app) =>
    app.server.start(port, { hostname: "0.0.0.0" })
  );
}
```

Keep the existing `createHelpdeskServer()` that does not listen, so tests keep
driving requests through `server.handle`. Both dev and production entries use
the same composition root.

### Generate, build, and deploy

```bash
bun x kwiva deploy:init railway
bun x kwiva deploy:env railway --check
bun x kwiva deploy:railway
```

Generated files:

```text
Dockerfile               Bun base image, frozen install, kwiva start
railway.json             build and start commands, healthcheckPath, replicas
dist/client/**           hashed client bundle
dist/.kwiva-assets.json  KWIVA_ASSET_MANIFEST target
.kwiva/deploy-report.json digest, route count, env hash
```

### Deploy a preview

```bash
bun x kwiva deploy:railway:preview pr-123
bun x kwiva deploy:migrate railway --env preview
bun x kwiva deploy:up railway --env preview
```

The preview uses its own database, Redis namespace, storage prefix, and auth
secrets.

### Verify the deployment

```bash
curl -s https://<HOST>/health/live
curl -s https://<HOST>/health/ready
bun test examples/help-desk/test/bun-host-smoke.test.ts
bun x kwiva deploy:logs railway --follow
```

### Promote and roll back

```bash
bun x kwiva deploy:promote railway <DEPLOYMENT_ID>
bun x kwiva deploy:rollback railway
```

## Cross-cutting gates and verification

### Engine-seal map

| Engine                                   | Sole owner                                    |
| ---------------------------------------- | --------------------------------------------- |
| `elysia`                                 | `@kwivajs/http`                               |
| `kysely`, `pglite`, `{ SQL } from "bun"` | `@kwivajs/data/dialect/*`                     |
| `keyv` and adapters                      | `@kwivajs/core`                               |
| `files-sdk` and subpaths                 | `@kwivajs/storage`                            |
| `@modelcontextprotocol/server`           | `@kwivajs/mcp`                                |
| Host SDKs, if ever required              | one declared file in a new ADR-gated provider |

App code imports only `@kwivajs/*`. Generated config is data, not app code.

### Dependency graph

- `@kwivajs/deploy` stays engine-free; provider packages depend on deploy, not
  the reverse.
- `@kwivajs/cli` depends on the engine packages; no package depends on
  `@kwivajs/cli`.
- Core keeps zero `@kwivajs/*` dependencies.
- `KNOWN_UNUSED` may only shrink.
- No cycle closes through `@kwivajs/cloud` or any provider package.

### Bundle and artifact gates

- The image contains no secret, env file, or dev-only dependency.
- File ≤400 lines and non-test function ≤80 lines against the committed
  baseline; no baseline increases.
- Artifact digest and route count are recorded in the build report.
- Generated config contains infrastructure values only, no business logic.

### Dev/prod parity

- Same config sections, same composition root, same route manifest, same MCP
  tool list, and the same model IR.
- Identical `Request`s against `server.start()` in dev and the started
  container produce the same status and body for GET, POST, validation
  errors, 404, auth failures, and one streaming response.
- Startup configuration differences are asserted by a probe, not assumed.

### Release gates

Every wave ends with:

```bash
bun run ci
bun run test
bun run typecheck
bun run lint
bun x changeset status
```

Live host calls belong in an opt-in integration suite guarded by environment
variables and preview cleanup. No live host dependency enters the default
suite.

### Definition of done for each wave

- ADRs are merged before engine code lands.
- New public constructs have a `defineX` factory and a `make:` generator.
- Engine-seal, graph, barrel, size-budget, and folder-convention gates pass.
- Barrel changes are additive only.
- Docs describe the new behavior and the gap register row is closed.
- A `minor` changeset covers every changed package.
- No baseline increases appear in `size-budget.test.ts`.

## Risks and mitigations

| Risk                                             | Severity | Mitigation                                                           |
| ------------------------------------------------ | -------- | -------------------------------------------------------------------- |
| `PORT` binding differs under the host proxy      | High     | B0 probe; explicit hostname in B1; regression test                   |
| Healthcheck rejected by host allowlist           | High     | Test the healthcheck hostname header in B1                           |
| Healthcheck treated as continuous monitoring     | High     | Document deploy-time scope; Cloud or external uptime owns monitoring |
| Migration runs against the transaction pooler    | High     | Unpooled URL contract and pre-deploy gate                            |
| Session features break under transaction pooling | High     | No advisory locks today; ADR required if they are added              |
| Volume deploy loses zero-downtime activation     | High     | Postgres + object storage in prod; volume is single-replica          |
| Replica-local cache or queue silently duplicated | High     | Preflight fails unsafe drivers; cross-replica tests                  |
| Cron runs skip when a task outlives its interval | Medium   | In-process Croner for short intervals; run-and-exit host cron        |
| WS upgrade fails through the proxy               | Medium   | B0 probe; SSE fallback and explicit realtime mode                    |
| MCP auth session state needs affinity            | Medium   | Bearer auth and per-environment tokens                               |
| Proxy IP headers collapse rate limits            | Medium   | Configure `auth.trustProxy` with the exact hop count                 |
| Secrets enter the image or generated config      | Medium   | Build gate rejects secrets; runtime injection only                   |
| Preview data leaks into production               | Medium   | Isolated DB, namespace, prefix, and secrets per preview              |
| Cloud topology conflicts with locked decisions   | Medium   | Additive `bun-host` preset; D1–D4 and D7 preserved                   |
| Provider SDK leaks into app code                 | Low      | Engine-seal gate; host CLI stays outside the image                   |

## Production checklist coverage

| Checklist item                        | Wave       |
| ------------------------------------- | ---------- |
| Runtime, port, hostname, start        | B0, B1     |
| Health endpoints and deploy gate      | B1         |
| Database, pool, migrations, search    | B3         |
| Cache, KV, storage, replicas          | B4         |
| Jobs, cron, events                    | B4         |
| MCP, realtime, auth, mail             | B5         |
| Logs, correlation ids, alerts         | B5         |
| Cloud topology and capability wiring  | B6         |
| Example, CI, rollback, release        | B6         |
| Engine seals, graph, artifacts, gates | Every wave |

## Non-goals

- PGLite in production.
- A fetch shim, Worker bundle, or second router.
- A new SQL, storage, cache, search, queue, or MCP engine.
- A `@kwivajs/railway` provider package before an ADR proves a host SDK is
  needed.
- Provider-native identity replacing Kwiva auth.
- Cloudflare edge policy running on the bun host under a Cloud deployment.
- Schema downgrades or automatic rollback of database changes.
- Treating in-process jobs, Croner, or memory cache as durable on a
  multi-replica deployment.
- Building `@kwivajs/panel`, `@kwivajs/ui-kit`, or the AI builder in these waves.

## Decision log

- The CLI prefix is `kwiva deploy:*`; the reference command is
  `kwiva deploy:railway`. Provider-neutral commands take `--host`.
- The plan is runtime-agnostic with Railway as the reference host; no new
  provider package lands in the first waves.
- Package ownership is staged: `@kwivajs/http` owns the runtime seam,
  `@kwivajs/cli` owns `kwiva deploy:*` and generated config in B1–B5, and
  `@kwivajs/deploy` owns neutral artifacts in B6.
- The reference application is help-desk; `examples/todo-app-m4-m7` is the
  interim executable check because help-desk has no code yet.
- Kwiva Cloud is the control plane; `bun-host` is a compute engine beneath it
  with a Railway adapter. Locked Cloud decisions D1–D4 and D7 are preserved.
- The managed compute host is the default substrate for both the control plane
  and deployed apps. `*.k.app` uses a wildcard hostname router with its registry
  in the control-plane data project, and two additive topologies — Standard and
  Edge-protected — are selected per environment. End-user docs in
  `docs/features/kwiva-cloud.md` are engine-agnostic.

## Execution order

```text
B0 -> B1 -> B2 -> B3 -> B4 -> B5 -> B6
```

B0 is a hard gate. B1 closes the runtime contract; B2 and B3 establish the
artifact and data path, and must not be parallelized because the data path
determines the build-time env contract. B4 makes state external, B5 layers the
app surface, and B6 proves the whole path and aligns Kwiva Cloud. Each wave
ships as its own `minor` changeset and stays separate from the provider and
R2b changesets.

## Open decisions

Confirm these boundaries before implementation; each has an owner and a wave:

1. **Host SDK** — none in the first waves; a provider package and engine seal
   require an ADR (B0, B6).
2. **Queue engine** — Croner plus the memory driver for one replica;
   `@kwivajs/jobs-pg-boss` or a Redis engine for many (B0, B4).
3. **Realtime** — native WS if the proxy allows upgrades; SSE otherwise (B0,
   B5).
4. **Storage default** — volume-backed `local` for one replica, `s3` for many
   (B4).
5. **Cloud composition** — additive `bun-host` value and topology preset, with
   Cloudflare still the edge owner under D2 (B6).
6. **ADR numbering** — ADR-0110 through ADR-0119 in the ADR-0025 registry (B0).
7. **Mail transport** — HTTP transport preferred; SMTP only after the B0
   egress probe (B0, B5).
