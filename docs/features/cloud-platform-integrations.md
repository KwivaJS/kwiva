# Kwiva Cloud Platform — three-provider integrated plan

**Status:** Proposed. This plan extends `docs/features/cloud.md` from two
providers to three and consumes `docs/integrations/neon.md`,
`docs/integrations/cloudflare.md`, and `docs/integrations/vercel.md`.

**Audience:** framework and platform maintainers implementing the hosted Kwiva
Cloud control plane.

## 0. Purpose

Kwiva Cloud is one control plane over three provider adapters:

- **Neon** — the data plane: branches, pooled Postgres, migrations, restore,
  FTS, Realtime, Object Storage.
- **Cloudflare** — the edge plane: Worker compute, Static Assets, R2, domains,
  TLS, WAF, Access, rate limits, Turnstile, Queues and Workflows.
- **Vercel** — the product-DX plane: Bun Functions, Blob, Fluid reuse, Cron,
  Preview Deployments, Upstash Redis, log drains, and Analytics.

The goal is one deterministic build, one immutable artifact, one deployment ID,
one encrypted secret store, and one audit trail, with the provider mix chosen
per environment. A project selects capabilities, not a vendor bundle.

This document is the source of truth for how the three integrations combine.
Where an individual provider doc describes a provider-native default that
conflicts with this document, this document wins for Kwiva Cloud deployments.
The one deliberate override is recorded in section 2.4: Cloudflare is always in
front in production, including for Vercel compute.

## 1. Locked decisions

These decisions were confirmed before this document was written.

| #   | Decision                                                                                                     | Consequence                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| D1  | Prefer Bun-runtime Vercel Functions                                                                          | `@kwivajs/vercel` targets Bun first; Vercel is the default compute for product-DX deployments      |
| D2  | Cloudflare is always in front in production, including Vercel compute                                        | Cloudflare is the single edge-policy owner; Vercel is hardened origin only                         |
| D3  | Prefer Bun.SQL                                                                                               | `kwiva-vercel` does not route to `node-pg`; Bun.SQL stays in the graph; Node fallback is ADR-gated |
| D4  | Queue adapters are config-selected options                                                                   | `@kwivajs/jobs` exposes multiple adapters; no hard-coded single queue service                      |
| D5  | Vercel Blob is the default file disk for product-DX previews; Neon Object Storage stays default for Balanced | Storage capability is preset-driven with per-preview prefixes                                      |
| D6  | `@kwivajs/vercel` ships in the first cloud increment                                                         | Vercel work lands in C0, C1, C3, C4, C5, and C7                                                    |
| D7  | ADR numbering is allocated once in `ADR-0025`                                                                | Provider and product plans use their reserved blocks; no number is hard-coded in code              |

D1 is interpreted as: Vercel Functions on Bun are the default compute for the
**product-DX preset**, while Neon Functions remain the default for the
data-centric **Balanced preset**. If the intent is to make Vercel the global
default for every preset, that requires an explicit amendment to section 5
before C0.

## 2. Scope and non-scope

### 2.1 In scope

- One capability registry covering all three providers.
- Four topology presets and the rules that validate them.
- Vercel Bun runtime, Bun.SQL dialect path, single fetch entry, and
  `vercel.json` plan.
- Cloudflare-front routing, origin hardening, domains, TLS, WAF, Access,
  rate limits, Turnstile, Static Assets, and R2.
- Neon branches, pooled and direct URLs, migrations, restore, FTS, Realtime,
  and Object Storage.
- Blob, R2, and Neon Object Storage behind the existing `@kwivajs/storage`
  contract.
- Cache/KV through Keyv and the opt-in `@kwivajs/store-redis` driver.
- Config-selected queue adapters, including `@kwivajs/jobs-pg-boss`,
  Cloudflare Queues/Workflows, and Vercel-side options.
- Auth coexistence, mail transports, events, MCP, realtime, observability,
  secrets, audit, RBAC, usage, templates, and the AI builder hook.
- Example deployments, gates, ADRs, risks, and release checklist.

### 2.2 Out of scope

- `@kwivajs/panel` and `@kwivajs/ui-kit` (M12). The embedded `/panel` route remains
  a separate product surface.
- Replacing Kwiva auth with a provider-native identity product.
- Moving SQL or FTS out of `@kwivajs/data`.
- Replacing `@kwivajs/jobs` with a provider queue primitive.
- A Node runtime fallback for Vercel in the first release. It is a documented
  ADR-gated contingency only.
- Building provider AI Gateway or Edge Config integrations before an ADR
  defines the seam.
- WebSocket upgrades inside Vercel Functions.
- Database downgrades or automatic schema rollback.
- Importing provider SDKs into app code or into `@kwivajs/cloud` directly.

### 2.3 Source basis

Verified from current provider documentation:

- Vercel Functions support Bun as an official runtime, and recommend one shared
  `api/` entry with a single `fetch` handler —
  `https://vercel.com/docs/functions/runtimes`,
  `https://vercel.com/docs/functions/runtimes/node-js`.
- Vercel Blob supports server-issued signed URLs with CDN-enforced constraints —
  `https://vercel.com/docs/vercel-blob/vercel-signed-urls`.
- Vercel Marketplace storage integrations inject credentials as environment
  variables — `https://vercel.com/docs/marketplace-storage`.

Verified in this repository:

- `AppServer.handle(request)` is the web-standard HTTP entry
  (`packages/http/src/server/server.ts:57`).
- Production Postgres uses the sealed Bun.SQL dialect
  (`packages/data/src/dialect/bun-sql.ts:1`).
- Neon and Cloudflare plans propose sealed `node-pg` and Hyperdrive dialects
  behind `kwiva-neon` and `kwiva-cloudflare` export conditions.
- Storage already supports `vercel-blob`, `s3` for R2 and Neon Object Storage,
  and a closed static driver registry.
- `@kwivajs/jobs-pg-boss` is an opt-in durable queue engine built on pg-boss.
- `@kwivajs/store-redis` is an opt-in `StoreDriver` registered as
  `redis-direct`.
- `@kwivajs/auth` now fails closed on forwarded client-IP headers unless
  `auth.trustProxy` is configured with `true` or a hop count.
- `@kwivajs/auth`, `@kwivajs/mail-resend`, and `@kwivajs/mail-smtp`
  are in-flight provider packages that must be released before depending on
  them.

Requires a spike before implementation:

- Vercel Bun runtime availability, `Bun.SQL` outbound TCP, region, memory,
  `maxDuration`, Fluid reuse, and entry export shape.
- Exact `files-sdk/vercel-blob` token option and injected Blob env name.
- WebSocket upgrade support on Vercel Functions; assume no.
- Availability and plan limits of Vercel Queues, Edge Config, and AI Gateway.

### 2.4 Supersession note

`docs/integrations/vercel.md` lists Vercel Firewall, domains, and rate limiting
as production policy options. Under D2, those capabilities are origin-only for
Kwiva Cloud production deployments. The Cloudflare plan owns production edge
policy. C4 includes updating the Vercel doc with this constraint.

## 3. Product boundary

Kwiva Cloud is a separate hosted product above Kwiva apps. It manages projects,
environments, deployments, databases, domains, security policies,
observability, teams, secrets, usage, and the AI builder. It is not embedded in
an app.

Kwiva Cloud does not:

- replace the embedded `/panel` route;
- replace Kwiva auth with Neon Auth, Cloudflare Access, or a Vercel product;
- move SQL or FTS into provider packages;
- replace `@kwivajs/jobs` with a provider queue;
- force every project into one runtime topology;
- rebuild the provider dashboards;
- import provider SDKs into app code or into `@kwivajs/cloud` directly.

Organization is the billing and identity boundary. Project is the deployment
boundary. Environment is the secret and binding boundary. Every action checks
a Cloud ability; UI hiding is cosmetic only.

## 4. Provider roles

| Capability                    | Primary                                                                       | Secondary / opt-in                        | Reason                                 |
| ----------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------- |
| Full-app runtime              | Vercel Bun for product DX; Neon Functions for Balanced; Worker for edge-first | other two presets                         | One runtime per deployment             |
| Postgres and branches         | Neon                                                                          | none in first increment                   | Branch per preview and instant restore |
| Migrations                    | Neon direct URL                                                               | provider-neutral CI step                  | Never through pooled traffic           |
| Static assets and CDN         | Cloudflare Static Assets                                                      | Vercel static output, R2                  | Cloudflare owns production ingress     |
| Domains and TLS               | Cloudflare                                                                    | none in production                        | Single edge-policy owner               |
| WAF, rate limits, bot control | Cloudflare                                                                    | Vercel Firewall for origin hardening only | Edge filters, not auth authorities     |
| Preview protection            | Cloudflare Access                                                             | Vercel preview access rules               | Never replaces Kwiva auth              |
| Object storage                | Vercel Blob for product DX; Neon Object Storage for Balanced                  | R2 for edge-first                         | Preset-driven, same storage contract   |
| Cache and KV                  | Postgres Keyv; Upstash Redis for product DX                                   | Cloudflare KV after ADR-0019 amendment    | Shared state, never memory             |
| Search                        | `@kwivajs/data` Postgres FTS                                                  | vector adapter later by ADR               | SQL stays in SQL-owning package        |
| Jobs                          | config-selected adapters                                                      | see section 9.7                           | Stable app-facing contract             |
| Realtime                      | Neon Realtime for Balanced; SSE for product DX                                | Durable Objects, external pub/sub         | Topology-dependent                     |
| Auth                          | Kwiva auth                                                                    | Better Auth coexistence                   | Kwiva remains authority                |
| MCP                           | App `/mcp` in the runtime                                                     | provider management MCP dev-only          | Never expose management tools          |
| Observability                 | Unified Cloud facade                                                          | provider-native deep links                | One deployment ID correlates all       |
| AI generation                 | `@kwivajs/ai`                                                                 | provider AI Gateway after ADR             | Keep model access out of runtime       |

## 5. Topology presets

### 5.1 Product DX — new default for this preset

```text
Cloudflare DNS + TLS + WAF + rate limits + Access
  -> Cloudflare Static Assets (hashed client bundle)
  -> Vercel Function (Bun runtime, one fetch entry)
       -> Neon pooled Postgres (branch per preview)
       -> Vercel Blob (signed uploads, preview prefix)
       -> Upstash Redis (cache/KV namespaces)
       -> config-selected queue adapter
```

Use for: teams that want preview-first workflow, Blob uploads, Cron, and
Vercel's developer experience.

### 5.2 Balanced

```text
Cloudflare edge and assets
  -> Neon Functions (Node 24, node-pg dialect)
       -> Neon pooled Postgres
       -> Neon Object Storage (s3 disk)
       -> Postgres Keyv and pg-boss queue
```

Use for: branch-heavy workflows, instant restore, and the simplest data story.

### 5.3 Edge-first

```text
Cloudflare Worker (lazy boot, Hyperdrive)
  -> Hyperdrive -> Neon Postgres
  -> R2 (s3 disk)
  -> Cloudflare Queues / Workflows
```

Use for: globally distributed low-latency HTTP and durable edge work.

### 5.4 Neon-only

Neon Functions with Neon Postgres and Neon Object Storage, without an external
edge layer in the first increment. Use for the simplest topology.

A fourth compute engine, **Bun host**, is proposed in
`docs/integrations/bun-host.md`. Kwiva Cloud deploys to it through the same
project, environment, artifact, and secret model described here; the runtime
is a long-lived Bun container (`runtime: "bun-host"`) with a host adapter
(Railway is the reference) instead of a Function or Worker. Bun.SQL stays the
runtime dialect, Cloudflare stays the production edge owner under D2, and
queue adapters stay config-selected under D4. The additive `bun-host` runtime
and topology preset land with that plan's B6 wave; until then this document's
three-provider presets remain the shipped set.

### 5.5 Composition rules

Selection order: environment override → project default → preset default →
capability registry default → actionable error.

Hard rules:

1. Runtime is singular per deployment.
2. Cloudflare is the production edge owner for every preset that has an edge.
3. Every preview gets a Neon branch, a Blob/R2/Neon-Object-Storage prefix, and
   a cache namespace.
4. Migrations run before activation through a direct, unpooled URL.
5. Vercel Firewall never owns production domains, WAF, or redirects.
6. Unsupported combinations fail at plan time, not at deploy time.
7. Unknown manifest fields are ignored; unknown schema versions fail clearly.

### 5.6 Cloudflare-front request flow

```text
Browser -> Cloudflare request ID
        -> WAF / rate limit / Access (previews)
        -> Static asset hit, or fetch to Vercel origin
        -> Vercel request ID propagated from Cloudflare header
        -> Kwiva deployment ID attached at ingestion
        -> Neon query correlation attached from @kwivajs/data
```

Origin hardening:

- Vercel project accepts traffic only from Cloudflare IP ranges where the plan
  permits; otherwise a shared secret header is verified at the origin.
- `auth.trustProxy` is configured with the exact number of trusted proxy hops.
  Without it, `@kwivajs/auth` ignores forwarded IP headers and rate limits by
  socket IP, which would collapse all Cloudflare traffic to one key.
- WAF and Vercel Firewall rules are never both applied to the same threat
  class. Cloudflare owns WAF and bot control; Vercel owns origin allowlisting.
- Health probes traverse Cloudflare to the origin. A green origin behind a
  broken Cloudflare rule is not a healthy deployment.

## 6. Master capability inventory

Labels: `[N]` Neon, `[Cld]` Cloudflare, `[V]` Vercel, `[Cloud]` control plane,
`[Later]` deferred.

### 6.1 Projects, Git, and deployments

- Organizations, members, RBAC, audit `[Cloud]`
- Projects, branch-to-environment mapping, manual and webhook deploys `[Cloud]`
- Deterministic build from generated manifest, `env: 'disable'` `[N][Cld][V]`
- Target-specific export conditions `[N][Cld][V]`
- Immutable artifacts with three plan files `[Cloud]`
- Status machine, promotion, rollback, retention `[Cloud]`
- Build logs streamed to Cloud UI and CLI `[Cloud]`
- AI builder preview hook with validation and approval `[Cloud]`

### 6.2 Compute runtimes

- Neon Functions bundle on Node 24 with `node-pg` and `onPool` `[N]`
- Cloudflare Worker bundle with Hyperdrive, lazy boot under 1s, 64 MiB limit `[Cld]`
- Vercel Functions bundle on Bun with one fetch entry `[V]`
- Node fallback for Vercel `[Later, ADR-gated]`
- Uniform `/health/live` and `/health/ready` `[V][Cloud]`

### 6.3 Data and database operations

- Pooled and direct URLs, branch per preview, branch lifecycle `[N]`
- Instant restore, snapshots, seed/reset, drift detection `[N]`
- Database Studio: schema browser, table editor, query console, migration history `[Cloud]`
- FTS indexes in migrations, never at boot `[N][Cld][V]`
- Tenant scoping into cache, storage, and search `[Cloud]`

### 6.4 State services

- Vercel Blob with signed uploads and preview prefixes `[V]`
- Neon Object Storage through the s3 disk `[N]`
- R2 through the s3 disk `[Cld]`
- Postgres Keyv cache/KV `[Cloud]`
- Upstash Redis via Keyv `redis` or `@kwivajs/store-redis` `redis-direct` `[V]`
- Cloudflare KV or Durable Objects `[Later, ADR-0019 amendment]`
- Hashed asset manifest for all three static paths `[N][Cld][V]`

### 6.5 Edge, domains, and security

- Cloudflare WAF, rate limits, bot controls, Turnstile, Access for previews `[Cld]`
- Cloudflare DNS generation, drift detection, TLS status, redirects, headers, cache policy `[Cld]`
- Vercel Firewall and origin hardening for Vercel compute `[V]`
- Environment-scoped encrypted secrets referenced by ID `[Cloud]`

### 6.6 Work, realtime, and MCP

- `@kwivajs/jobs` with config-selected adapters `[Cloud][N][Cld][V]`
- Vercel Cron triggers plus external queue `[V]`
- Cloudflare Queues and Workflows `[Cld]`
- Neon Realtime `[N]`
- Cloudflare Durable Object realtime `[Later]`
- Vercel SSE fallback `[V]`
- App `/mcp` with bearer auth on stateless runtimes `[N][Cld][V]`
- Provider management MCP development-only `[N][Cld][V]`

### 6.7 Operations and product features

- Unified logs, metrics, traces, errors, alerts with deployment-ID correlation `[Cloud]`
- Neon logs/Functions metrics `[N]`
- Cloudflare Workers Logs and Tail Workers `[Cld]`
- Vercel log drains and OTEL `[V]`
- Job runs, MCP runs, health checks, provider deep links `[Cloud]`
- Usage, quotas, spend controls, templates, integration marketplace `[Cloud]`
- AI builder preview and deploy hook `[Cloud]`

## 7. Shared seams

### 7.1 Generated manifest

The existing `GeneratedCloudManifest` gains additive fields. Dev scans disk;
deployment builds inject the manifest with `Bun.build({ files })` for all three
targets.

```ts
export interface GeneratedCloudManifest {
  readonly schemaVersion: 1;
  readonly config: readonly ConfigEntry[];
  readonly units: Readonly<Record<string, readonly ManifestUnit[]>>;
  readonly modules: readonly ModuleEntry[];
  readonly layouts: readonly LayoutEntry[];
  readonly assets: readonly AssetEntry[];
  readonly panel?: PanelEntry;
  readonly deployment: DeploymentEntry;
  readonly target?: "neon" | "cloudflare" | "vercel";
  readonly planRefs?: readonly string[];
  readonly edgeOwner?: "cloudflare" | "none";
  readonly queueAdapter?: string;
  readonly storageDisk?: string;
}
```

Rules:

- schema version `1` is additive-only;
- no absolute path, timestamp, secret, token, or connection string appears in
  the manifest;
- unknown fields are ignored by older readers;
- unknown versions fail with an actionable error;
- `PanelEntry` is the data-only deployment descriptor for the generated Panel
  bundle and contains no source paths or secrets;
- the dev path and build path assemble the same app.

### 7.2 Dialect conditions

| Condition          | Dialect                           | Sealed import                             | Used by           |
| ------------------ | --------------------------------- | ----------------------------------------- | ----------------- |
| default dev/test   | PGLite or Bun.SQL                 | `dialect/pglite.ts`, `dialect/bun-sql.ts` | Bun dev           |
| `kwiva-neon`       | `node-pg` with `onPool`           | `dialect/node-pg.ts`                      | Neon Functions    |
| `kwiva-cloudflare` | Hyperdrive `pg`, cached and fresh | `dialect/hyperdrive.ts`                   | Cloudflare Worker |
| `kwiva-vercel`     | Bun.SQL, provider manifest only   | `dialect/bun-sql.ts`                      | Vercel Functions  |

D3 means `kwiva-vercel` must not introduce a fourth dialect. If the V0 spike
fails, the fallback to `node-pg` requires an ADR amendment and a new plan gate.

Bundle gate:

- Vercel bundles must contain a `bun` specifier for the SQL dialect and must
  not contain `pg`.
- Neon bundles must not contain a `bun` specifier.
- Worker bundles must not contain a `bun` specifier and must stay under
  64 MiB uncompressed.

### 7.3 Boot lifecycle

| Provider   | Constraint                     | Shared implementation rule          |
| ---------- | ------------------------------ | ----------------------------------- |
| Neon       | module scope lost on eviction  | persist durable state in Postgres   |
| Cloudflare | global scope under 1s          | lazy boot on first request, memoize |
| Vercel     | warm instances and Fluid reuse | memoize once on `globalThis`        |

`@kwivajs/deploy` defines a neutral runtime contract. Provider packages implement
it. Request-scoped work stays request-scoped. Never re-register models,
reload config, or rebuild the router per request.

### 7.4 Secrets and environment translation

One encrypted Cloud secret store with environment scope, version IDs, and
redacted diffs. Provider adapters translate references:

| Provider   | Translation                         | Rule                         |
| ---------- | ----------------------------------- | ---------------------------- |
| Neon       | runtime env references on Functions | no inline values             |
| Cloudflare | Wrangler bindings                   | `env: 'disable'` at build    |
| Vercel     | project env variables               | no literals in `vercel.json` |

Every build uses `env: 'disable'`. An artifact scanner rejects tokens,
connection strings, absolute paths, and timestamps in all three plan files.
Preview environments cannot read production secrets.

### 7.5 Artifact layout

```text
artifacts/<deployment-id>/
  manifest.json
  functions/                 # Neon Functions bundle
  worker/                    # Cloudflare Worker bundle
  vercel/                    # Vercel fetch entry + generated vercel.json
  assets/                    # hashed client bundle
  plans/neon.json
  plans/cloudflare.json
  plans/vercel.json
  reports/build.json         # route count, bundle size, env hash, adapter names
```

One artifact may contain several target bundles. Activation selects one runtime
plan and one edge plan.

### 7.6 Health contract

- `/health/live`: process-level liveness, no dependency calls.
- `/health/ready`: short-timeout checks for Postgres, cache, storage, and any
  configured queue adapter.
- Production readiness traverses Cloudflare to the origin.
- A deployment is active only after live, ready, asset, and database probes
  pass.

### 7.7 Capability adapters

| Capability | Contract owner                | Adapters                                                                                                                     |
| ---------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Cache/KV   | `@kwivajs/core` `StoreDriver` | Keyv `redis`, `postgres`, `@kwivajs/store-redis` `redis-direct`, memory for dev only                                         |
| Jobs       | `@kwivajs/jobs` `QueueEngine` | in-memory dev, `@kwivajs/jobs-pg-boss`, Cloudflare Queues, Cloudflare Workflows, Vercel Queues, Upstash QStash, Redis worker |
| Storage    | `@kwivajs/storage`            | `local`, `memory`, `s3` (Neon Object Storage, R2), `vercel-blob`                                                             |
| Search     | `@kwivajs/data`               | Postgres FTS only in v1                                                                                                      |
| Realtime   | `@kwivajs/http`               | Bun `.ws()` dev, Neon Realtime, SSE, Durable Objects later                                                                   |
| MCP        | `@kwivajs/mcp`                | streamable HTTP in runtime, stdio dev, management MCP dev-only                                                               |

Adapter rules:

- one primary adapter per capability per preset, with config-selected
  overrides;
- every adapter is behind the app-facing contract;
- every new external SDK gets an engine seal and an ADR;
- adapter name is recorded in job runs, logs, and build reports;
- plan validation fails when an adapter is selected without credentials or a
  runtime implementation.

## 8. Package graph and ownership

```text
@kwivajs/deploy        -> @kwivajs/core
@kwivajs/neon          -> @kwivajs/core, @kwivajs/deploy
@kwivajs/cloudflare    -> @kwivajs/core, @kwivajs/deploy
@kwivajs/vercel        -> @kwivajs/core, @kwivajs/deploy, @kwivajs/http,
                        @kwivajs/data, @kwivajs/storage,
                        @kwivajs/mcp, @kwivajs/jobs, @kwivajs/mail
@kwivajs/cloud         -> @kwivajs/core, @kwivajs/deploy, @kwivajs/neon,
                        @kwivajs/cloudflare, @kwivajs/vercel, @kwivajs/ai
@kwivajs/ai            -> @kwivajs/core, @kwivajs/deploy
@kwivajs/jobs-pg-boss  -> @kwivajs/jobs
@kwivajs/store-redis   -> @kwivajs/core
@kwivajs/auth -> @kwivajs/auth, @kwivajs/data
@kwivajs/mail-resend   -> @kwivajs/mail
@kwivajs/mail-smtp     -> @kwivajs/mail
@kwivajs/cli           -> @kwivajs/deploy, @kwivajs/neon, @kwivajs/cloudflare,
                        @kwivajs/vercel, @kwivajs/cloud, @kwivajs/ai
```

Rules:

- provider packages never depend on `@kwivajs/cloud`, `@kwivajs/ai`, or
  `@kwivajs/cli`;
- `@kwivajs/deploy` stays engine-free;
- `@kwivajs/cloud` never imports provider SDKs directly;
- app code imports only `@kwivajs/*`;
- `KNOWN_UNUSED` may only shrink;
- barrel exports are additive-only.

### 8.1 Engine seals

| Engine                       | Only allowed in                               |
| ---------------------------- | --------------------------------------------- |
| `elysia`                     | `@kwivajs/http`                               |
| `kysely`, PGLite, Bun.SQL    | `@kwivajs/data/dialect/*`                     |
| `pg` for Neon                | `@kwivajs/data/dialect/node-pg.ts`            |
| `pg` for Hyperdrive          | `@kwivajs/data/dialect/hyperdrive.ts`         |
| `keyv`, ioredis              | `@kwivajs/core`, `@kwivajs/store-redis`       |
| `files-sdk` and subpaths     | `@kwivajs/storage`                            |
| `@modelcontextprotocol/*`    | `@kwivajs/mcp`                                |
| `pg-boss`                    | `@kwivajs/jobs-pg-boss`                       |
| Neon SDKs                    | `@kwivajs/neon`                               |
| Wrangler and Cloudflare SDKs | `@kwivajs/cloudflare`                         |
| Vercel SDKs, if any          | one declared file in `@kwivajs/vercel/build/` |
| LLM SDKs                     | `@kwivajs/ai` provider subpaths               |

### 8.2 CLI surface

Existing provider commands are reused and wrapped:

```text
kwiva make:<construct>
kwiva vercel:build | status | deploy:plan | deploy | migrate
kwiva vercel:preview:create | preview:delete | env:pull | env --check | logs
kwiva neon:build | status | deploy:plan | deploy | migrate
kwiva neon:branch:create | reset | delete | env:pull
kwiva cloudflare:build | status | deploy:plan | deploy | migrate
kwiva cloudflare:preview:create | preview:delete | env:pull
kwiva cloudflare:domain:plan | domain:apply | domain:status
kwiva cloudflare:security:plan | security:apply
kwiva deploy:plan | deploy | status | rollback
kwiva cloud:project | cloud:env | cloud:secret | cloud:usage
```

## 9. Feature delivery mapping

| Capability                                   | Adapter                                  | Primary preset       | Wave |
| -------------------------------------------- | ---------------------------------------- | -------------------- | ---- |
| Projects, environments, RBAC, secrets, audit | `@kwivajs/deploy`, `@kwivajs/cloud`      | all                  | C0   |
| Git builds and artifacts                     | `@kwivajs/deploy`                        | all                  | C1   |
| Neon branch, pooled/direct URL, migrations   | `@kwivajs/neon`                          | all previews         | C2   |
| Database Studio                              | `@kwivajs/cloud`, `@kwivajs/neon`        | Balanced             | C2   |
| Neon Functions runtime                       | `@kwivajs/neon`                          | Balanced             | C3   |
| Vercel Bun Functions runtime                 | `@kwivajs/vercel`                        | product DX           | C3   |
| Cloudflare Worker runtime                    | `@kwivajs/cloudflare`                    | edge-first           | C3   |
| Cloudflare front and origin hardening        | `@kwivajs/cloudflare`, `@kwivajs/vercel` | production           | C4   |
| Domains, TLS, DNS, WAF, Access, Turnstile    | `@kwivajs/cloudflare`                    | production           | C4   |
| Vercel Blob and signed uploads               | `@kwivajs/storage`, `@kwivajs/vercel`    | product DX           | C5   |
| Neon Object Storage and R2 disks             | `@kwivajs/storage`                       | Balanced, edge-first | C5   |
| Upstash Redis cache/KV                       | `@kwivajs/core`, `@kwivajs/store-redis`  | product DX           | C5   |
| Config-selected queue adapters               | `@kwivajs/jobs`                          | all                  | C6   |
| Vercel Cron triggers                         | `@kwivajs/vercel`                        | product DX           | C6   |
| Cloudflare Queues and Workflows              | `@kwivajs/cloudflare`                    | edge-first           | C6   |
| SSE and Realtime                             | `@kwivajs/http`, `@kwivajs/neon`         | product DX, Balanced | C6   |
| MCP bearer auth                              | `@kwivajs/mcp`                           | all                  | C6   |
| Unified observability                        | `@kwivajs/cloud`                         | all                  | C7   |
| Usage, quotas, templates, AI hook            | `@kwivajs/cloud`, `@kwivajs/ai`          | all                  | C8   |
| Hardening and release                        | all packages                             | all                  | C8   |

## 10. Revised wave plan

The cloud.md slices C0 through C7 are extended rather than discarded. C8 is
added for the combined release. Each wave ends in a review stop with evidence.

### C0 — Foundation for three providers

**Goal:** one registry, one secret store, one audit trail, one graph.

**Changes**

- Scaffold `@kwivajs/deploy` and `@kwivajs/cloud` with a domain folder and
  `index.ts` in each.
- Define project, environment, secret, audit, and capability records.
- Add capability descriptors for all three providers, including:
  `runtime`, `edge`, `database`, `assets`, `domains`, `security`, `cache`,
  `storage`, `queue`, `search`, `realtime`, and `observability`.
- Implement selection order: environment override → project default → preset
  default → registry default → actionable error.
- Enforce D2: production deployments with an edge must select Cloudflare as
  edge owner.
- Implement RBAC with owner, admin, developer, viewer, and billing roles.
  Deny by default.
- Implement encrypted, environment-scoped secrets with version IDs and
  redacted diffs.
- Implement audit events with actor, action, target, project, environment,
  timestamp, and redacted diff.
- Add engine seals for all three provider packages and the opt-in jobs/store
  providers.
- Resolve ADR numbering (D7) and allocate the Vercel ADR block.

**Gates**

- `bun test packages/deploy packages/cloud`
- `bun run typecheck`
- functionality suite with clean `dist/`
- capability registry tests, RBAC deny paths, secret redaction, audit
  immutability, graph acyclicity, barrel additive behaviour

**Changeset:** new packages at `0.0.1`; additive minors elsewhere.

**Review stop C0:** capability matrix, registry tests, ADR block, graph green.
Do not start C1 if the edge-owner rule is not enforced.

### C1 — Git builds and provider-neutral artifacts

**Goal:** one commit produces deterministic artifacts and plan files.

**Changes**

- Git connection records with least-privilege scopes and masked tokens.
- Branch-to-environment mapping for production and previews.
- Build matrix for `kwiva-neon`, `kwiva-cloudflare`, and `kwiva-vercel`.
- Bun.SQL for Vercel (D3); `node-pg` for Neon; Hyperdrive for Worker.
- `env: 'disable'` for all builds; inject generated manifest with `files`.
- Emit `manifest.json`, three bundles, asset output, and three plan files.
- Status machine: queued, building, applying, verifying, active, failed,
  cancelled, rolled back.
- Promotion reuses an artifact; rollback reactivates a prior artifact.
- CLI wrappers `kwiva deploy:*`.
- Artifact scanner: no secrets, connection strings, absolute paths, or
  timestamps.

**Gates**

- deterministic artifact hash for the same commit and env hash;
- three plan files generated and reviewable;
- Vercel bundle contains `bun` SQL specifier and no `pg`;
- Neon and Worker bundles contain no `bun` specifier;
- promotion and rollback work without rebuilding source.

**Changeset:** minor for `@kwivajs/deploy`, `@kwivajs/cloud`, `@kwivajs/cli`.

**Review stop C1:** build report, artifact tree, secret scan, promotion and
rollback demo.

### C2 — Data plane shared by all topologies

**Goal:** every topology uses Neon branches and safe migrations.

**Changes**

- Add `directUrl` additively to `DatabaseConfig`.
- Node pg dialect behind `kwiva-neon`; `onPool` with `attachDatabasePool`;
  small pool.
- Vercel previews map to Neon branches even though they run on Vercel.
- Worker previews map to Hyperdrive bindings over Neon branches.
- Direct, unpooled migrations before activation; no DDL at boot.
- Branch lifecycle: create, reset, delete, seed, restore.
- Database Studio contracts: schema browser, table editor, query console,
  migration history, drift detection.
- Tenant scoping propagated to cache, storage, and search.

**Gates**

- migration ordering against a real Neon branch;
- branch-per-preview for all three topologies;
- FTS query parity between dev and Neon;
- Database Studio reads branch-scoped data only;
- no pooled DDL.

**Changeset:** minor for `@kwivajs/neon`, `@kwivajs/data`, `@kwivajs/cloud`.

**Review stop C2:** branch topology diagram, migration logs, Database Studio
scoping tests.

### C3 — Compute adapters for all three runtimes

**Goal:** health and parity on Neon Functions, Cloudflare Worker, and Vercel
Functions.

**Changes**

- `@kwivajs/neon`: Functions bundle, generated `neon.ts`, health route.
- `@kwivajs/cloudflare`: Worker bundle, lazy boot under 1s, 64 MiB gate,
  `wrangler.jsonc`, cached and fresh Hyperdrive bindings.
- `@kwivajs/vercel`: Bun build target, one `api/index` fetch entry, `createVercelFetch`,
  `globalThis` boot memoization, generated `vercel.json`, `maxDuration`,
  regions, static output, `KWIVA_ASSET_MANIFEST`.
- V0 spike resolved: Bun runtime export shape and `Bun.SQL` egress verified.
- Dual-runtime parity suite for all three handlers.
- Uniform `/health/live` and `/health/ready`.

**Gates**

- bundle size and boot budget checks;
- parity for GET, POST, validation errors, 404, auth failures, streaming,
  MCP tool list;
- no `listen()` in production entries;
- no second Vercel Function created from `api/`.

**Changeset:** new `@kwivajs/vercel` at `0.0.1`; minor for `@kwivajs/neon`,
`@kwivajs/cloudflare`, `@kwivajs/cli`.

**Review stop C3:** three smoke runs, parity report, bundle reports. If the
Bun.SQL spike fails, stop and amend D3 before continuing.

### C4 — Edge, domains, assets, and security

**Goal:** Cloudflare owns production edge; Vercel is hardened origin.

**Changes**

- Cloudflare Static Assets with hashed names and `run_worker_first` routes.
- Cloudflare domains, TLS status, DNS generation, drift detection, redirects,
  headers, edge cache policy.
- WAF managed and custom rules, rate limits, bot controls, Turnstile.
- Cloudflare Access for preview hostnames only.
- Vercel Firewall configured for origin allowlisting only; no production
  domain or WAF ownership.
- `auth.trustProxy` configured with exact trusted proxy hops for edge-fronted
  deployments.
- Update `docs/integrations/vercel.md` with the D2 constraint.
- Add CLI wrappers for domain and security plan/apply/status.

**Gates**

- asset probes on all three presets;
- domain and TLS status reviewable and reversible;
- WAF and rate-limit validation;
- Access preview scoping;
- forged forwarded-IP header cannot rotate auth lockout key;
- forbidden-pattern check on generated `vercel.json`.

**Changeset:** minor for `@kwivajs/cloudflare`, `@kwivajs/vercel`, `@kwivajs/auth`
only if additive config is needed.

**Review stop C4:** edge topology diagram, domain/TLS report, security plan,
forwarded-header test.

### C5 — State services

**Goal:** shared, namespaced, non-local state in production.

**Changes**

- Storage capability by preset: Vercel Blob for product DX, Neon Object
  Storage for Balanced, R2 for edge-first.
- Vercel signed upload URLs through the Kwiva `SignedUpload` contract with
  content-type and size constraints.
- Preview prefixes derived from commit SHA.
- Cache/KV: Postgres Keyv default; Upstash Redis for product DX through Keyv
  `redis` or `@kwivajs/store-redis` `redis-direct`.
- Fail-closed production validation against memory, file, and sqlite drivers.
- Cross-instance cache visibility and tag invalidation tests.
- Asset manifest generation for all static paths.

**Gates**

- signed upload/download round-trip for Blob, s3 disks;
- cache write in one instance visible in another;
- preview data isolation;
- no memory driver in production;
- engine seal unchanged.

**Changeset:** minor for `@kwivajs/storage`, `@kwivajs/core`,
`@kwivajs/store-redis`, `@kwivajs/vercel`.

**Review stop C5:** storage config matrix, signed URL flow, cross-instance
tests.

### C6 — Jobs, realtime, and MCP

**Goal:** durable work and tool access without relying on warm instances.

**Changes**

- `@kwivajs/jobs` config-selected adapters (D4):
  `@kwivajs/jobs-pg-boss` for Postgres, Cloudflare Queues, Cloudflare Workflows,
  Vercel Queues, Upstash QStash, Redis worker, plus in-memory dev.
- Vercel Cron emits triggers to an authenticated internal endpoint; the
  endpoint enqueues through the selected adapter.
- Cloudflare Queues and Workflows behind the same job contract.
- Realtime: Neon Realtime for Balanced, SSE for product DX, Durable Objects
  later; fail builds on undeclared `api.ws()` routes in Vercel mode.
- MCP: streamable HTTP with bearer auth on stateless runtimes; register tools
  through the custom composition root; management MCP development-only.
- Adapter name recorded in job-run observability.

**Gates**

- adapter selection matrix validated at plan time;
- queued job survives instance restart;
- cron trigger rejects unsigned calls;
- MCP `tools/list`, `tools/call`, and 401 tests on all three runtimes;
- no management tool in production `/mcp`.

**Changeset:** minor for `@kwivajs/jobs`, `@kwivajs/jobs-pg-boss`,
`@kwivajs/cloudflare`, `@kwivajs/vercel`, `@kwivajs/mcp`.

**Review stop C6:** adapter matrix, queue trace, cron trace, MCP tests.

### C7 — Unified observability

**Goal:** one deployment ID correlates every signal.

**Changes**

- Normalized log records with deployment ID, request ID, provider, environment,
  and severity.
- Ingest Neon Functions logs and metrics, Cloudflare Workers Logs and Tail
  Workers, Vercel log drains and OTEL.
- Map Cloudflare request ID → Vercel request ID → deployment ID.
- Metrics for requests, latency, errors, cold starts, DB pool, cache, storage,
  jobs, and MCP.
- Trace view across edge, runtime, database, queue, and tool spans.
- Error grouping, alerts, provider-native deep links.
- Redaction at ingestion: no secrets, tokens, MCP payload bodies, or request
  payloads.

**Gates**

- correlation IDs present across all three sources;
- alerts fire in preview;
- secret-pattern scan clean;
- log volume and ingestion load tested.

**Changeset:** minor for `@kwivajs/cloud`, provider packages for exporters.

**Review stop C7:** dashboards, alert firing, redaction scan.

### C8 — Product features, hardening, and release

**Goal:** ship the first cloud increment with every capability accounted for.

**Changes**

- Team invitations, role changes, usage by project/environment/provider,
  quotas, spend controls, templates, integration marketplace.
- AI builder preview hook: validated patch artifacts only, protected preview,
  explicit approval before production or high-risk preview.
- Preview retention and expiry policies.
- Full security review, load test, disaster recovery drill, preview isolation
  across two projects and three environments.
- Rollback drills for Neon Functions, Worker, Vercel origin, domains, and
  bindings.
- Documentation and ADR index updates; changesets consumed.

**Gates**

- `bun run ci` twice in succession;
- functionality suite with clean `dist/`;
- all capabilities shipped or explicitly Later;
- no provider SDK import outside owner packages;
- no secret in artifacts, logs, traces, manifests, or audit diffs.

**Changeset:** release cycle for new and additively changed packages.

**Review stop C8 / final:** full gate run, security sign-off, docs review,
example deployment walkthrough.

## 11. Example deployments

### 11.1 Product DX — help-desk

Primary reference: `docs/example/help-desk.md`. It uses the custom composition
root needed because `withApp` does not yet initialize services and all M11
sections.

```text
help-desk
  Cloudflare front: domain, TLS, WAF, Access, Static Assets
  Vercel origin: api/index fetch entry, Bun runtime
  Neon: preview branch, pooled URL, migrations, FTS
  Vercel Blob: attachments with preview/<sha>/ prefix
  Upstash Redis: cache and KV namespaces
  Queue: config-selected adapter
```

Commands:

```bash
bun x kwiva make:vercel
bun x kwiva vercel:env --check
bun x kwiva vercel:build
bun x kwiva deploy:plan --preset product-dx
bun x kwiva deploy --env preview
bun x kwiva deploy:status
bun x kwiva deploy:rollback <deployment-id>
```

### 11.2 Balanced — todo-app-m4-m7

Small parity app: Neon Functions, Cloudflare edge and assets, Neon Object
Storage, Postgres Keyv and pg-boss.

### 11.3 Edge-first — todo-app-m4-m7

Same source, Worker bundle, Hyperdrive bindings, R2 disk, Cloudflare Queues.
Verify route and MCP parity against the other two presets.

## 12. Verification matrix

| Level                 | Command or check                                                                            | Proves                                         |
| --------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Typecheck             | `bun run typecheck`                                                                         | strict TypeScript across new packages          |
| Unit                  | `bun test packages/deploy packages/cloud packages/neon packages/cloudflare packages/vercel` | contracts, registry, plans, adapters           |
| App tests             | `bun run test`                                                                              | workspace package tests                        |
| Functionality         | `bun test test/functionality/ --path-ignore-patterns="archive"`                             | engine seals, graph, barrels, budgets, folders |
| Full CI               | `bun run ci`                                                                                | full pipeline                                  |
| Provider smoke        | Functions, Worker, Vercel fetch fixtures                                                    | build, manifest, health, assets                |
| Secret scan           | artifacts, logs, manifests, audit diffs                                                     | no credential leakage                          |
| Isolation             | cross-project and cross-environment attempts                                                | preview roles cannot read production           |
| Rollback drill        | promote, deploy, rollback, verify                                                           | immutable artifacts reactivated safely         |
| Domain drill          | plan, apply, status, drift, remove                                                          | DNS/TLS reversible                             |
| Forwarded-header test | forged `X-Forwarded-For`                                                                    | auth trust policy fails closed                 |
| Queue restart test    | enqueue, restart, drain                                                                     | durable adapter works                          |

Gate updates expected:

| Gate                        | Change                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------ |
| `engine-imports.test.ts`    | add Vercel, pg-boss, store-redis, Better Auth, and mail provider engines to owning packages only |
| `graph.test.ts`             | new provider packages stay acyclic; core stays zero `@kwivajs/*`; `KNOWN_UNUSED` only shrinks    |
| `barrel-surface.test.ts`    | new subpaths add symbols; existing symbols never removed or renamed                              |
| `size-budget.test.ts`       | new files ≤400 lines, functions ≤80 lines; baseline only shrinks                                 |
| `folder-convention.test.ts` | every new domain folder has `index.ts`                                                           |

## 13. ADRs to add

Allocate from ADR-0050 through ADR-0065, the Cloud block in the accepted
numbering registry (`docs/framework/adr/ADR-0025-adr-numbering-registry.md`).
These labels are local planning identifiers, not ADR numbers.

| Planning label | Decision                                                                            |
| -------------- | ----------------------------------------------------------------------------------- |
| Cloud ADR 1    | Add engine-free `@kwivajs/deploy` and `@kwivajs/cloud` with an acyclic graph        |
| Cloud ADR 2    | Capability composition with one runtime and one edge owner per deployment           |
| Cloud ADR 3    | Immutable artifact plus provider-neutral plans define promotion and rollback        |
| Cloud ADR 4    | Neon is the shared data plane; Node `node-pg` dialect for Neon Functions            |
| Cloud ADR 5    | Cloudflare owns production edge, domains, TLS, WAF, Access, rate limits, Turnstile  |
| Cloud ADR 6    | Cloudflare Access protects previews and does not replace Kwiva auth                 |
| Cloud ADR 7    | Database Studio is read-only by default for queries and audited for mutations       |
| Cloud ADR 8    | Unified observability uses deployment-ID correlation and redacts payloads           |
| Cloud ADR 9    | Cloud secrets are environment-scoped, encrypted, referenced by ID, never inlined    |
| Cloud ADR 10   | AI builder patches require validation before preview and approval before production |
| Cloud ADR 11   | Management MCP remains development-only                                             |
| Cloud ADR 12   | Vercel Bun Functions are the product-DX default runtime with Bun.SQL                |
| Cloud ADR 13   | Vercel Node fallback requires an amendment and a new dialect decision               |
| Cloud ADR 14   | Config-selected queue adapters behind `@kwivajs/jobs`                               |
| Cloud ADR 15   | Storage adapters are preset-driven: Blob, Neon Object Storage, R2                   |
| Cloud ADR 16   | Cloud decisions use ADR-0050–ADR-0065 from the ADR-0025 registry                    |

## 14. Risks and mitigations

| Risk                                                | Mitigation                                                                  |
| --------------------------------------------------- | --------------------------------------------------------------------------- |
| `@kwivajs/cloud` becomes a god package              | deploy contracts in `@kwivajs/deploy`; behaviour in provider packages       |
| Three providers create divergent dialects           | four-condition matrix with one dialect per condition; Vercel reuses Bun.SQL |
| Bun.SQL unavailable on Vercel                       | V0 spike is hard gate; fallback requires ADR amendment                      |
| Two edge layers conflict                            | D2 single edge owner; forbidden-pattern check on `vercel.json`              |
| Forwarded IP spoofing rotates auth lockout key      | explicit `auth.trustProxy` hop count; forged-header test                    |
| Queue option sprawl                                 | adapter contract first, one ADR/seal per adapter, plan-time validation      |
| Secrets embedded in artifacts                       | `env: 'disable'`, secret references, artifact scans                         |
| Preview data crosses environments                   | Neon branch plus Blob/R2/Object-Storage prefixes and cache namespaces       |
| Jobs treated as durable without an external adapter | plan fails when no durable adapter is configured                            |
| Observability duplicates or leaks payloads          | normalized records, redaction at ingestion                                  |
| Domain/TLS drift breaks production                  | plan, status, drift detection, explicit apply, rollback drill               |
| AI builder bypasses gates                           | validated artifacts only; explicit approval                                 |
| Scope exceeds first increment                       | every capability has a wave or an explicit Later decision                   |

## 15. Documentation and release updates

- Add `docs/features/kwiva-cloud.md` as the engine-agnostic product surface;
  provider names stay in engineering docs and never appear in that document.
- Add this document to `docs/features/cloud.md` reading order and spec list.
- Add Cloud integration notes to all three provider docs: secret references,
  branch mapping, deployment records, plan files, edge-owner rule.
- Update `docs/framework/06-package-map.md` with `deploy`, `cloud`, `neon`,
  `cloudflare`, `vercel`, `ai`, `jobs-pg-boss`, `store-redis`, and provider
  mail/auth packages.
- Update `docs/framework/07-feature-catalog.md` with Cloud-facing `defineX`
  constructs and `make:` generators.
- Update project structure docs for generated manifests and plan files.
- Keep `docs/features/panel.md`, `docs/features/ui-kit.md`, and
  `docs/features/ai-builder.md` boundaries distinct from Cloud.
- Add the cloud milestone to `docs/phases/00-master-plan.md` and release
  checklist entries to `docs/r1-r2-r3.md` without rewriting history.
- Add all ADRs with resolved numbers.
- New packages at `0.0.1`; additive minors elsewhere; no breaking changes.

## 16. Open decisions

Remaining items to confirm before C0:

1. Exact Vercel Bun Functions export shape and `Bun.SQL` egress on the target
   plan and region.
2. First-increment queue adapters: recommended `postgres` via
   `@kwivajs/jobs-pg-boss`, `cloudflare-queues`, `vercel-queues`,
   `upstash-qstash`.
3. Whether product-DX preview URLs are Cloudflare hostnames only, or Vercel
   preview URLs also exposed behind Access.
4. Exact engine package names for QStash and Redis queue adapters.
5. Retention windows for previews, artifacts, logs, and audit.
6. Whether Keyv `redis` or `@kwivajs/store-redis` `redis-direct` is the primary
   product-DX cache driver; both remain supported.

## 17. Final definition of done

The first Kwiva Cloud increment is done when:

- every capability in section 6 is shipped in C0–C8 or explicitly marked Later
  with a tracked decision;
- three provider adapters build, deploy, and pass health and parity checks;
- Cloudflare is the production edge owner in every edge-fronted topology;
- Vercel runs on Bun with Bun.SQL in the first release;
- queue, storage, cache, and realtime adapters are config-selected and
  validated at plan time;
- one deployment ID correlates Neon, Cloudflare, Vercel, job, and MCP signals;
- no secret appears in artifacts, logs, traces, manifests, or audit diffs;
- rollback and preview isolation drills pass for all three providers;
- full gates and release checks are green.

## 18. Execution order

```text
C0 -> C1 -> C2 -> C3 -> C4 -> C5 -> C6 -> C7 -> C8
```

C0 and C1 are hard gates for all providers. C2 must precede C3 because the data
path determines plan-time env contracts. C4 must precede C5 because the edge
owner determines storage and cache ingress. No wave starts before the previous
review stop is signed off.

## 19. Unified product surface and locked hosting decisions

`docs/features/kwiva-cloud.md` is the end-user product surface. It combines the
capabilities of the compute, edge, and data integrations into one Kwiva Cloud
story and deliberately never names the underlying services. End users see
capabilities and topologies, not providers. This document and the provider
plans remain the engineering source of truth.

### 19.1 Locked decisions

These decisions refine the three-provider plan without changing D1–D7 for the
serverless presets:

| Decision                                                                        | Consequence                                                                                                                                   |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| The managed compute host runs both the Cloud control plane and deployed apps    | One substrate for the product; the control plane has its own managed data project, separate from customer apps                                |
| Every app receives an automatic `*.k.app` hostname                              | A single wildcard-hostname router resolves `Host` to the app, environment, and active deployment through a registry in the control plane      |
| Two topologies ship per environment: Standard and Edge-protected                | Standard uses host-level TLS and firewall; Edge-protected keeps D2, with the edge as the single policy owner and the app as a hardened origin |
| The data plane is the managed Postgres and object-storage integration           | No host-provided database or cache service is the default; branches, pooled/direct URLs, restore, FTS, and object storage keep their owners   |
| Single-replica state is the default; the multi-replica shared driver is per app | Preflight fails multi-replica deployments until an explicit shared driver is configured                                                       |
| The Elysia/Vercel example is a reference only                                   | Its minimal build shape informs simplicity; no code, plugin, or config file is adopted                                                        |

Mapping from the end-user surface to internal values:

| End-user name      | Internal value                                                                         |
| ------------------ | -------------------------------------------------------------------------------------- |
| Standard           | `bun-host` runtime with the `railway-standalone` topology                              |
| Edge-protected     | `bun-host` runtime with the `railway-cloudflare` topology                              |
| Automatic hostname | wildcard router over the `*.k.app` custom domain                                       |
| Managed data       | Neon project for the control plane; one project per Cloud project or app for customers |

### 19.2 Effects on existing decisions

- D1 and D3 still govern serverless compute; this topology uses the existing
  Bun.SQL dialect and adds no fourth dialect.
- D2 is scoped to the Edge-protected topology. Standard has no external edge
  layer, so host-level TLS and firewall are the only public controls.
- D4 remains: queue adapters stay config-selected behind `@kwivajs/jobs`.
- D5 and D6 are unchanged; object storage and the Vercel preset keep their
  existing definitions.
- D7 is satisfied: ADR-0025 allocates the Bun-host block ADR-0110–ADR-0119.
  No ADR number is hard-coded in implementation code.

### 19.3 Delivery alignment

The waves in `docs/integrations/bun-host.md` carry this topology:

- B0–B5 implement the runtime contract, artifact, data path, state policy, and
  full app surface.
- B6 adds the `bun-host` runtime and both topology values to the Cloud
  capability registry and proves the end-to-end path.
- The wildcard router and hostname registry are part of B4 and B6; the hostname
  registry lives in the control-plane data project, not in process memory.
- ADRs from the 0110–0119 block record the hosting substrate, wildcard router,
  two topologies, and the single-replica state policy before implementation.

No provider SDK enters app code or `@kwivajs/cloud` directly. Host operations
stay behind `@kwivajs/deploy` and thin `kwiva deploy:*` commands.
