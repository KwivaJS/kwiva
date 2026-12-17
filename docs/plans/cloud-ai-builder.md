# Kwiva Cloud and AI Builder Execution Plan

> **For agentic workers:** This is the program-level execution plan. Each batch
> (K0–K11, A0–A5) receives its own task-level plan at execution time and runs
> through `subagent-driven-development` or `executing-plans` with review stops.
> Checkboxes track batch deliverables, not individual code steps.

**Status**: Proposed · **Date**: 2026-12-15 (host research) · **Revision 2**
**ADR**: numbers are assigned through the registry in
`docs/framework/adr/ADR-0025-adr-numbering-registry.md`. Cloud uses
ADR-0050–0065, Bun host ADR-0110–0119, AI builder ADR-0098–0107, Cloudflare
edge ADR-0026–0038, Vercel ADR-0039–0049. The Neon block is not yet allocated
(K0).
**Scope**: Kwiva Cloud (Console, deployment/operations engine, data plane) and
Kwiva AI Builder, plus the host adapters, packages, gates, and docs they need.
**Sequence**: shared contracts → Cloud Engine → Console → data platform →
usage/plans → scale adapters → AI Builder. M12 (`@kwivajs/panel`,
`@kwivajs/ui-kit`) is not a v1 blocker.

**Goal:** Ship Kwiva Cloud v1 as a provider-invisible PaaS: a Console for
humans and agents, a Deployment/Operations Engine that reconciles real
infrastructure, isolated preview environments per branch, managed Postgres
branches, and a policy-bound AI Builder.

**Architecture:** Two engine-free framework packages carry the product
contracts. `@kwivajs/deploy` owns provider-neutral deployment records, plans,
artifacts, previews, promotion, rollback, capabilities, and the host-adapter
interface. `@kwivajs/cloud` owns the shared control-plane domain: organizations,
projects, environments, secrets, audit, RBAC, capabilities, hostnames, usage,
and the command/query contracts both the Console and the Engine use. Host
engines stay sealed in provider adapters. The Console is a presentation/BFF
client; the Engine is the system of record and executor. `apps/cloud` hosts
four entrypoints from one codebase: `console`, `api`, `worker`, and `router`.

**Tech Stack:** Bun, strict TypeScript, `@kwivajs/http` (Elysia engine),
`@kwivajs/data` (Kysely/PGlite/Bun.SQL), `@kwivajs/auth` (Better Auth),
`@kwivajs/jobs` + `@kwivajs/jobs-pg-boss`, `@kwivajs/storage`, `@kwivajs/mail`,
`@kwivajs/events`, `@kwivajs/client`, `@kwivajs/ui`, `@kwivajs/mcp`, Postgres,
Neon branches, Cloudflare edge policy, OCI images, and the functionality gates
under `test/functionality/`.

**Spec:** this plan is operational. The normative specs remain:

- `docs/features/kwiva-cloud.md` — user-facing Cloud product surface.
- `docs/features/cloud.md` — Cloud control-plane detail (kept, re-scoped in K0).
- `docs/features/cloud-platform-integrations.md` — three-provider detail; its
  serverless waves are Cloud v2 (banner in K0).
- `docs/integrations/bun-host.md` — long-lived Bun host engine detail.
- `docs/integrations/neon.md`, `docs/integrations/cloudflare.md`,
  `docs/integrations/vercel.md` — provider mechanics.
- `docs/features/ai-builder.md` — AI Builder detail (re-scoped in K0).
- `docs/framework/06-package-map.md`, `docs/framework/07-feature-catalog.md`,
  `docs/framework/adr/ADR-0025-adr-numbering-registry.md`,
  `docs/engineering-coding-standard.md`, `AGENTS.md`.

**Document map:** this file is the single execution checklist. The files above
remain deep specs. Where this plan and a spec disagree on v1 scope, this plan
wins until the spec is corrected in K0.

**Audience and outcome:** framework and platform maintainers. After v1, a
developer connects a repository, gets a preview per branch, promotes to
production, rolls back, inspects logs and usage, edits their database safely,
and generates an app with the AI Builder — without ever seeing Railway, Neon,
Cloudflare, Render, Vercel, AWS, or DigitalOcean.

## Global Constraints

- Runtime and package manager are Bun: `bun install`, `bun test`, `bun x`.
- App code imports only `@kwivajs/*`. Host SDKs, Neon SDKs, Cloudflare clients,
  AWS SDKs, Vercel APIs, OCI clients, and LLM SDKs are imported only inside the
  single `@kwivajs/*` package that wraps them.
- Every app-facing construct is a `defineX` factory with a
  `kwiva make:<construct>` generator. Provider adapters are config-selected
  engines, never `defineX`.
- The `@kwivajs/*` dependency graph is strictly acyclic. `@kwivajs/core` has zero
  `@kwivajs/*` dependencies. Nothing depends on `@kwivajs/cli`.
- The model IR is frozen and additive-only. `MODEL_IR_VERSION` stays `1`.
- Public barrel exports are additive-only except inside a new product package
  that has not shipped a stable surface.
- Strict TypeScript: `strict`, `noUncheckedIndexedAccess`,
  `verbatimModuleSyntax`.
- Logging goes through `@kwivajs/core`’s logger (evlog). No ad-hoc `console.log`
  in framework runtime code.
- No LLM or model call in framework runtime code or `@kwivajs/mcp`. Model calls
  live in the Cloud-side builder service through `@kwivajs/ai/providers`.
- Every engine import is covered by the engine-seal gate; every package
  dependency by the graph gate.
- Provider names never appear in end-user UI, email, docs, invoices, or error
  messages (D9).

---

## 1. Locked decisions

| #   | Decision                                                                                                         | Consequence                                                                                                                        |
| --- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| D1  | **Bun host first**: one long-lived Bun process per deployment, with _Standard_ and _Edge-protected_ topologies   | Serverless plans are additive adapters, not the v1 shape                                                                           |
| D2  | **Railway is the v1 reference host**; Render is adapter #2; DigitalOcean (App Platform + MicroVMs) is adapter #3 | `@kwivajs/deploy` host contract is mandatory from K1                                                                               |
| D3  | **Vercel is a Console/serverless target, never the whole platform**                                              | Vercel can serve the Console, marketing, and serverless API; workers and previews stay on a long-lived host                        |
| D4  | **AWS is the enterprise/private-cloud substrate**, not the v1 default                                            | A complete AWS runbook exists; it is exercised at K11                                                                              |
| D5  | **Console and Engine are separate deploy units and trust boundaries**                                            | Four entrypoints (`console`, `api`, `worker`, `router`); Console never touches providers                                           |
| D6  | **Sandboxed builder + immutable OCI images**                                                                     | A deployment is an image digest plus manifest and provider plan. Promotion activates a digest; rollback reactivates a prior digest |
| D7  | **Local patch engine first** for AI Builder                                                                      | A0–A2 deliver contracts, policy, generation, validation locally; A3 adds Cloud previews after K5                                   |
| D8  | **One execution plan, keep the specs**                                                                           | This file is the checklist; K0 adds banners and corrections to the specs                                                           |
| D9  | **Provider invisibility**                                                                                        | End users see Kwiva concepts only; support tooling may see provider IDs                                                            |
| D10 | **Free tier runs on an elastic runtime; paid runs always-on**                                                    | Free users get scale-to-zero/sleep; Pro gets always-on, autoscaling, custom domains                                                |
| D11 | **Postgres-only state for v1**                                                                                   | `pg-boss` queue and Postgres Keyv remove Redis from the critical path                                                              |
| D12 | **Cloud v1 does not depend on M12**                                                                              | Console targets `@kwivajs/ui`; Panel/ui-kit integration is v1.x                                                                    |

Derived decisions:

- `apps/cloud` is a new workspace root; K4 extends root workspaces and
  `scripts/workspace.ts` to `apps/*`.
- Cloud v1 ships both topologies. Edge protection uses the Cloudflare edge
  slice in `@kwivajs/cloudflare` (DNS, proxy/TLS mode, Access, basic WAF and rate
  limits). Cloudflare compute stays v2.
- `@kwivajs/neon` is v1 for project/branch lifecycle, connection URLs, and
  object-storage binding. Neon Functions compute is v2.
- The AI Builder v1 UI target is `@kwivajs/ui`.

---

## 2. Current state

| Area              | Specs say                                                                                | Repository actually has                                                                                                                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Packages          | 19 packages, including `@kwivajs/auth-better-auth`, `mail-smtp`, `store-redis`, `search` | **16** packages: auth, cli, client, core, data, events, http, jobs, jobs-pg-boss, mail, mail-resend, mcp, storage, testing, ui, workflows. Search lives in `@kwivajs/data`; auth is Better Auth inside `@kwivajs/auth`. |
| Cloud packages    | `@kwivajs/deploy`, `cloud`, `neon`, `cloudflare`, `vercel` proposed                      | None exist.                                                                                                                                                                                                             |
| AI package        | `@kwivajs/ai` proposed, ADR-gated                                                        | Does not exist.                                                                                                                                                                                                         |
| App root          | `apps/cloud` implied by Cloud plans                                                      | No `apps/` directory; root workspaces only include `packages/*`.                                                                                                                                                        |
| Panel / UI kit    | Referenced throughout Cloud and AI specs                                                 | Neither exists; M12 is next.                                                                                                                                                                                            |
| CLI               | `kwiva neon:*`, `cloudflare:*`, `deploy:*` described                                     | No deploy or provider commands exist.                                                                                                                                                                                   |
| Runtime seams     | Host contract needed                                                                     | `AppServer.start(port)`, `ServerLimits.hostname`, and `shutdown()` exist; `PORT`/`HOST` reading, health routes, and a production start entry do not.                                                                    |
| Database contract | Pooled runtime + direct migration URL                                                    | `DatabaseConfig` has no `directUrl` yet.                                                                                                                                                                                |
| Jobs              | Durable option                                                                           | Drivers are `memory` and `pg-boss`; no Redis engine.                                                                                                                                                                    |
| Cloud waves       | `cloud.md` C0–C7; `cloud-platform-integrations.md` C0–C8                                 | Two numbering schemes with different meanings.                                                                                                                                                                          |
| Direction         | Three serverless providers (D1–D7) **and** long-lived Bun host (§19)                     | Newest docs point to bun-host; wave plans still assume three-provider shape.                                                                                                                                            |
| ADR registry      | One allocation authority                                                                 | Neon has no reserved block; everything else is allocated.                                                                                                                                                               |

---

## 3. Definitions and target shape

### 3.1 Topologies

| Topology           | Shape                                                                               | When                                           |
| ------------------ | ----------------------------------------------------------------------------------- | ---------------------------------------------- |
| **Standard**       | Bun process behind the host’s TLS/ingress, serving directly                         | Default for previews and small production apps |
| **Edge-protected** | Cloudflare in front of the Bun origin for WAF, Access, rate limits, DNS/edge policy | Production and protected previews              |

One runtime per deployment. Cloudflare is never a second runtime in v1; it is
edge policy only.

### 3.2 Capability matrix

| Capability     | v1                                                                           | v2                                                       |
| -------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------- |
| Runtime        | Long-lived Bun container on a host adapter (Railway reference)               | Vercel Bun Functions, Neon Functions, Cloudflare Workers |
| Edge           | Cloudflare DNS/proxy/TLS mode, Access, basic WAF/rate limits                 | Workers compute, Hyperdrive, advanced edge routing       |
| Database       | Neon Postgres: project, branch per environment/preview, pooled + direct URLs | Neon Functions, Realtime                                 |
| Assets/storage | `@kwivajs/storage` with S3-compatible object storage                         | Vercel Blob, Cloudflare R2                               |
| Queue/jobs     | `@kwivajs/jobs` + `@kwivajs/jobs-pg-boss`                                    | Cloudflare Queues, Vercel Cron                           |
| Cache/KV       | `@kwivajs/core` cache/KV (memory or Postgres)                                | Managed Redis/KV                                         |
| Search         | Postgres FTS in `@kwivajs/data`                                              | External search adapters                                 |
| Realtime       | WS when the proxy allows, SSE otherwise                                      | Provider realtime                                        |
| Observability  | evlog + host logs + Cloud records                                            | Provider log drains and analytics                        |

### 3.3 Console vs Engine

|                                      | Console                                                                      | Engine                                                                                                                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nature                               | Product UI + BFF                                                             | Control plane + execution                                                                                                                                                |
| Owns                                 | Navigation, forms, diffs, log viewer, DB workspace UI, onboarding, approvals | Deployment state machine, build queue, sandbox, provider adapters, branch lifecycle, migrations, routing registry, health gating, promote/rollback, TTL, metering, audit |
| Credentials                          | User session only                                                            | Provider API keys, registry credentials, signing keys                                                                                                                    |
| State                                | Read models and UI state                                                     | System of record                                                                                                                                                         |
| Can be down without stopping deploys | Yes                                                                          | No                                                                                                                                                                       |
| Imports providers                    | Never                                                                        | Yes, through sealed adapters                                                                                                                                             |

### 3.4 Artifact and deployment model

- A build produces an immutable **OCI image**, a generated manifest, a
  provider plan, and a build report.
- A deployment references an image digest, environment, commit SHA, and
  status. Records are append-only.
- Promotion activates a digest in the target environment. Rollback
  reactivates a prior digest; nothing is rebuilt.
- Previews are deployments with a TTL, an isolated database branch, and a
  protected hostname.
- Activation is gated on `/health/live`, `/health/ready`, route, asset, and
  database probes.

### 3.5 Environments and hostnames

- Every record carries `orgId` from day one.
- Environment kinds: `production`, `preview`, `development`.
- Preview: `<project>-<branch-slug>-<short-id>.<preview-domain>`.
- Production: `<project>.<app-domain>`; custom domains v1.x.
- Names are flat single labels under the wildcard. No nested wildcards.
- Preview protection defaults to authenticated access (Cloudflare Access in
  Edge-protected, signed session cookies in Standard).

### 3.6 Account model

Kwiva owns the provider accounts. End users never sign up for Railway, Neon,
Cloudflare, Render, Vercel, AWS, or DigitalOcean.

| Layer                           | Account owner | Visible to end user |
| ------------------------------- | ------------- | ------------------- |
| Host workspace/API key          | Kwiva         | No                  |
| Neon organization/API key       | Kwiva         | No                  |
| Cloudflare zone, storage bucket | Kwiva         | No                  |
| Container registry              | Kwiva         | No                  |
| Kwiva org/project/environment   | End user      | Yes                 |
| `*.k.app` hostname, preview URL | End user      | Yes                 |

Every provisioned resource is named `<kwivaOrgId>/<projectId>/<environmentId>`
and recorded in the `@kwivajs/cloud` resource registry. Provider projects and
environments mirror Kwiva projects and environments. Resource pools shard
across provider accounts as limits approach.

### 3.7 Plans

|                  | Hobby (free)             | Pro ($20/seat) | Team ($50/seat)               |
| ---------------- | ------------------------ | -------------- | ----------------------------- |
| Projects         | 1                        | 10             | Unlimited                     |
| Runtime          | Scale-to-zero / sleeps   | Always-on      | Always-on + autoscaling       |
| Custom domains   | No                       | Yes            | Yes                           |
| Previews         | 1, 7-day TTL             | 10, 30-day TTL | Unlimited, configurable       |
| Build minutes/mo | 30                       | 500            | 2,000                         |
| Compute ceiling  | 0.25 vCPU / 512 MB       | 2 vCPU / 2 GB  | 8 vCPU / 16 GB                |
| DB               | 100 MB, 0.25 CU cap      | 10 GB, 2 CU    | 100 GB, 8 CU                  |
| Edge protection  | Basic                    | Edge-protected | Edge-protected + custom rules |
| AI Builder       | 10 validated generations | 200            | 1,000                         |
| Support          | Community                | Email          | Priority                      |

Exact prices are product decisions; limits are the enforceable part. Entitlement
records and usage meters ship before any billing adapter.

---

## 4. Hosting research

### 4.1 Requirement profile

| Requirement                             | Evidence                                 | Implication                                                            |
| --------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------- |
| Long-lived Bun process on injected port | `AppServer.start(port)`, `shutdown()`    | Any container host; “Bun support” is irrelevant if the image ships Bun |
| Wildcard `*.k.app` + TLS                | `kwiva-cloud.md` §9.1                    | Host wildcard or Kwiva router                                          |
| Private networking                      | Router → app, app → DB                   | Host must provide it or the router goes public                         |
| Isolated untrusted execution            | AI Builder validation, sandboxed builder | Shared-kernel containers are insufficient                              |
| Postgres with branching                 | Preview DBs                              | Neon is the only cheap copy-on-write option                            |
| Object storage                          | Uploads, assets                          | S3-compatible external if the host lacks it                            |
| Cheap idle                              | Free tier                                | Scale-to-zero or pause/resume                                          |
| Small-team ops                          | v1                                       | Managed > self-hosted                                                  |

### 4.2 Candidate comparison

Verified 2026-12-15 unless marked. Prices are list prices in USD.

| Provider          | Best Bun primitive                             | Wildcard            | Postgres                              | Free tier                                                         | v1 verdict                                                      |
| ----------------- | ---------------------------------------------- | ------------------- | ------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------- |
| **Railway**       | Container services, workers, cron, volumes     | Verify              | Managed PG/Redis                      | $5/mo credit; $5 Hobby, $20 Pro workspace                         | **v1 reference**: fastest all-services path                     |
| **Neon**          | n/a (DB)                                       | n/a                 | Branching, autoscaling, scale-to-zero | Permanent Free plan                                               | **v1 DB**: branch per preview                                   |
| **Cloudflare**    | Workers (v2), R2, Access, WAF, DNS             | Yes                 | Hyperdrive                            | Free edge plan                                                    | **v1 edge**                                                     |
| **Render**        | Web/private services, workers, cron, sandboxes | Yes, all plans      | Render PG or Neon                     | Free web (512 MB, sleeps), free PG (1 GB, 30-day)                 | **Adapter #2**; free instances are demo-grade                   |
| **Vercel**        | Functions, Sandbox, Cron, Queues, Blob         | Verify              | Marketplace/Neon                      | Hobby free; Pro $20/seat                                          | **Console/serverless only**                                     |
| **DigitalOcean**  | App Platform + MicroVMs                        | Yes on App Platform | Managed PG $15+                       | No free services tier                                             | **Adapter #3**; best sandbox primitive                          |
| **AWS**           | ECS Fargate (Firecracker), Lightsail           | Yes via ALB/ACM     | RDS/Aurora                            | Thin/12-month                                                     | **Enterprise substrate**; $36/mo per 1 vCPU/2 GB before ALB/NAT |
| **Google Cloud**  | Cloud Run, GKE                                 | Via global LB       | Cloud SQL/AlloyDB                     | Best hyperscaler free tier (180k vCPU-s, 360k GiB-s, 2M requests) | Scale alternative                                               |
| **Azure**         | Container Apps, AKS                            | Via Front Door      | Azure PG                              | Same free grant as GCP                                            | Scale alternative                                               |
| **Oracle Cloud**  | OCI VMs, OKE                                   | Via LB              | Autonomous PG                         | Historically large always-free ARM                                | Unverified; account risk                                        |
| **IBM Cloud**     | Code Engine                                    | Via LB              | Databases for PG                      | Code Engine free tier                                             | Unverified; niche                                               |
| **Hetzner**       | Cloud VPS, dedicated                           | DIY                 | Self-host                             | None                                                              | Cheapest raw; most ops                                          |
| **UpCloud**       | Cloud Servers, Managed K8s                     | DIY                 | Managed DB                            | 30-day trial                                                      | Premium VPS, zero egress                                        |
| **Scaleway**      | Instances, Serverless Containers               | DIY                 | Managed PG                            | Startup credits up to €36k                                        | Best EU alternative                                             |
| **Fly.io**        | Machines                                       | Yes ($1/mo cert)    | Managed PG $4+                        | $5/mo credit                                                      | Best low-level dynamic compute                                  |
| **Koyeb**         | Serverless VMs                                 | Yes                 | Serverless PG                         | 5h free PG                                                        | Watch: Mistral acquisition                                      |
| **Alibaba Cloud** | ACK, ECS                                       | Via SLB             | ApsaraDB PG                           | Limited                                                           | Only for Asia market                                            |

### 4.3 Recommendation by workload

| Workload                    | Pick                          | Reason                                                                  |
| --------------------------- | ----------------------------- | ----------------------------------------------------------------------- |
| Control plane + router (v1) | **Railway**                   | Long-lived containers, workers, cron, private networking, fastest setup |
| Customer DB branches        | **Neon**                      | Copy-on-write branches, scale-to-zero, pooled/direct URLs               |
| Edge policy                 | **Cloudflare**                | D2 and wildcard/DNS/Access                                              |
| Second host adapter         | **Render**                    | Wildcard on all plans, sandboxes, simple API                            |
| Third host adapter          | **DigitalOcean**              | MicroVMs for isolated previews and sandboxes                            |
| Enterprise/private          | **AWS**                       | Fargate isolation, RDS, S3, WAF, regions, compliance                    |
| Console/serverless front    | **Vercel**                    | Best dashboard/serverless DX, not a worker host                         |
| Free-tier runtime at scale  | **GCP Cloud Run** or MicroVMs | True scale-to-zero; Render free hours do not scale                      |

### 4.4 Cost scenarios

Assumptions: one control plane, router, worker, cron, one builder, ~10 previews
active a few hours a day, small customer DB set.

| Stack                                  | Monthly estimate   | Notes                                                                    |
| -------------------------------------- | ------------------ | ------------------------------------------------------------------------ |
| Railway + Neon + Cloudflare            | **$110–140**       | API $30, router $15, worker $20, PG $15–26, Neon $16–26, R2 $5, CF $0–20 |
| Render + Neon                          | **$60–120**        | Similar resources; free instances are capped at 750 h/workspace          |
| Vercel (Console) + Railway (Engine)    | **$20–40 extra**   | Vercel Pro $20/seat plus usage                                           |
| AWS (Fargate + ALB + NAT + RDS + Neon) | **$145–190**       | Before Savings Plans/Graviton                                            |
| DigitalOcean                           | **$100–130**       | App Platform + MicroVMs + PG                                             |
| Hetzner VPS + Dokploy                  | **$35–50 + time**  | Single point of failure                                                  |
| Hetzner bare metal                     | **$90–120 + time** | Wins only at density                                                     |

### 4.5 Free-tier capacity model

Render’s free facts (verified): 0.1 CPU/512 MB web services, 15-minute spin-down,
~1-minute wake, **750 free instance hours per workspace per month**, pooled
bandwidth and build minutes, no private ingress, free Postgres 1 GB and expires
after 30 days.

```text
N_free ≈ min(
  750 / active_hours_per_user_per_month,
  build_minutes / (deploys × minutes_per_deploy),
  bandwidth_gb / bandwidth_per_user,
  services_available,                # 25 on Render Hobby
  Neon_branch_capacity
)
```

| Active hours/user/month | Max free users on 750 h |
| ----------------------- | ----------------------- |
| 730 (always-on)         | 1                       |
| 30 (1 h/day)            | 25                      |
| 15 (30 min/day)         | 50                      |
| 5 (10 min/day)          | 150                     |
| 2.5 (5 min/day)         | 300                     |

Conclusion: Render free instances support **tens to a few hundred** free users,
and one always-on app consumes the pool. A Vercel-scale free tier requires an
elastic runtime (Cloud Run request-based, or MicroVM pause/resume), with the
control plane on Railway/Render and paid apps always-on. Neon is not the
bottleneck if preview branches expire: 1,000 free users at 10 minutes of DB
activity/day is roughly 1,250 CU-hours (~$130/mo on Launch).

---

## 5. Product surface and feature parity

### 5.1 What Vercel does (from its docs)

- A deployment is the result of a successful build of a project; every
  deployment has a unique URL and an environment (Local, Preview, Production).
- Deployments enter from Git, Drop, CLI, Deploy Hooks, or REST API.
- The dashboard is one client: Project → Deployments, Deployment Summary,
  Resources (middleware, static assets, functions), logs, redeploy, inspect,
  assign domain, promote to production.
- Separate platform services are surfaced in the same console: CDN, Rolling
  Releases, Instant Rollback, Feature Flags, Observability, WAF, Bot
  Management, BotID, Deployment Protection, AI Gateway, Sandbox, Workflows,
  MCP servers, Connect, Claim Deployments.

### 5.2 What Laravel Cloud does (from its docs)

- Dashboard-first, but CLI, API, and MCP are equal clients.
- Framework detection configures the runtime; Bun is a supported runtime for
  Node-family frameworks.
- Resources are first-class: MySQL, Serverless Postgres, Valkey, managed
  queues with auto-scaling workers, worker clusters, object storage,
  WebSockets, email, AI Model Gateway.
- Execution features are separate: zero-downtime deploys, autoscaling,
  scale-to-zero with sub-500 ms wake, PR preview environments, SSL/load
  balancing, Cloudflare edge, logs and metrics.

### 5.3 Kwiva feature catalog

Owner: **C** Console, **E** Engine, **S** shared domain, **X** external.
Tier: **V1**, **V1.x**, **V2**. Effort: S/M/L.

#### Onboarding and projects

| Feature                                                                  | Tier | Effort | Owner |
| ------------------------------------------------------------------------ | ---- | ------ | ----- |
| Kwiva framework auto-detection (version, package manager, monorepo root) | V1   | S      | S     |
| Import from GitHub / GitLab / Bitbucket with least-privilege scopes      | V1   | M      | E     |
| Project templates (Helpdesk, SaaS starter, Blog, AI app)                 | V1   | M      | S     |
| One-click project from AI Builder                                        | V1   | M      | S     |
| Region selection and environment groups                                  | V1   | S      | S     |
| Monorepo base directory and watch paths                                  | V1.x | M      | E     |
| Project clone, transfer, archive                                         | V1.x | S      | S     |
| Import from Docker image or public URL                                   | V1.x | S      | E     |

#### Builds and deployments

| Feature                                             | Tier | Effort | Owner |
| --------------------------------------------------- | ---- | ------ | ----- |
| Push-to-deploy, PR previews, manual deploy from SHA | V1   | M      | E     |
| Immutable OCI artifact + deployment report          | V1   | M      | E     |
| Build log streaming, download, redaction            | V1   | S      | E     |
| Deployment status machine, queue, cancellation      | V1   | S      | E     |
| Promotion and instant rollback                      | V1   | S      | E     |
| Zero-downtime activation gated on health probes     | V1   | M      | E     |
| Deploy hooks, webhooks, API-triggered deploys       | V1   | S      | E     |
| Build cache with explicit invalidation              | V1.x | M      | E     |
| Deployment diff (env, migrations, routes, image)    | V1.x | M      | E     |
| Maintenance mode                                    | V1.x | S      | E     |
| Deploy protection (password/shared token)           | V1.x | S      | E     |
| Canary and blue-green releases                      | V2   | L      | E     |
| Scheduled and pre-warmed deploys                    | V2   | M      | E     |

#### Runtime and scaling

| Feature                                      | Tier | Effort | Owner |
| -------------------------------------------- | ---- | ------ | ----- |
| Scale-to-zero (Hobby) and always-on (Pro)    | V1   | M      | E     |
| Compute sizes 512 MB → 32 GB                 | V1   | S      | E     |
| Health checks, graceful drain, `PORT`/`HOST` | V1   | M      | E     |
| WebSocket/SSE with explicit mode             | V1   | M      | E     |
| Horizontal autoscaling                       | V1.x | M      | E     |
| Pre-warm capacity                            | V2   | M      | E     |
| Multi-region runtime                         | V2   | L      | E     |

#### Data platform

| Feature                                                                       | Tier | Effort | Owner |
| ----------------------------------------------------------------------------- | ---- | ------ | ----- |
| Postgres branch per environment/preview                                       | V1   | M      | E     |
| Pooled runtime + direct migration URL                                         | V1   | S      | E     |
| PITR, snapshots, restore                                                      | V1   | M      | E     |
| Pooling and branch autoscaling/scale-to-zero policy                           | V1   | S      | E     |
| DB workspace: schema browser, table browser, read-only SQL, migration history | V1   | L      | C+E   |
| Row editor, branch diff, seed/reset, drift detection, query export            | V1.x | L      | C+E   |
| Read replicas                                                                 | V1.x | M      | E     |
| Object storage with signed uploads and per-preview prefixes                   | V1   | M      | E     |
| Cache/KV and search (Postgres FTS)                                            | V1   | S      | E     |
| Managed Key Value for multi-replica                                           | V1.x | S      | E     |
| Realtime (Neon Realtime behind sealed queries)                                | V1.x | M      | E     |
| Managed email (Resend)                                                        | V1.x | S      | E     |
| AI Gateway / model access with metering                                       | V1.x | M      | E     |

#### Domains, edge, security

| Feature                                                   | Tier | Effort | Owner |
| --------------------------------------------------------- | ---- | ------ | ----- |
| Automatic `*.k.app` hostnames                             | V1   | M      | E     |
| Custom domains + managed TLS + DNS drift detection        | V1   | M      | E     |
| Preview access protection                                 | V1   | S      | E     |
| Static asset CDN and hashed manifest                      | V1   | M      | E     |
| Edge-protected: WAF, rate limits, Turnstile, bot controls | V1.x | M      | E     |
| Redirects and custom headers                              | V1.x | S      | E     |
| Edge cache policy                                         | V2   | M      | E     |
| DDoS protection                                           | V1   | S      | X     |

#### Identity, teams, governance

| Feature                                          | Tier | Effort | Owner |
| ------------------------------------------------ | ---- | ------ | ----- |
| Organizations, members, invitations, five roles  | V1   | M      | S     |
| Immutable audit log with filters and export      | V1   | M      | E     |
| API tokens and scoped resource tokens            | V1   | M      | S     |
| MCP server + scoped token for agents             | V1   | M      | S     |
| 2FA/passkeys                                     | V1.x | S      | S     |
| SSO (SAML/OIDC) and SCIM                         | V2   | M      | S     |
| IP allow lists and network-isolated environments | V2   | S      | E     |

#### Observability and operations

| Feature                                                      | Tier | Effort | Owner |
| ------------------------------------------------------------ | ---- | ------ | ----- |
| Unified logs with deployment/request correlation             | V1   | M      | E     |
| Metrics: requests, latency, errors, cold starts, pool, queue | V1   | M      | E     |
| Job runs, retries, dead letters                              | V1   | S      | E     |
| Alerts by email, Slack, webhook                              | V1.x | S      | E     |
| Distributed traces and error grouping                        | V1.x | L      | E     |
| MCP tool runs and approvals                                  | V1.x | S      | S     |
| Status page, incidents, SLA, changelog                       | V2   | S      | X     |

#### Usage, plans, billing

| Feature                                                            | Tier | Effort | Owner |
| ------------------------------------------------------------------ | ---- | ------ | ----- |
| Usage meters and dashboard by project/environment                  | V1   | M      | E     |
| Quotas, spend limits, alerts at 50/80/90%, optional compute pause  | V1.x | M      | S     |
| Plans, subscriptions, invoices, tax, credits, trials               | V1.x | L      | S     |
| Metered add-ons (build minutes, compute, DB CU, egress, AI tokens) | V1.x | M      | S     |

#### AI Builder

| Feature                                      | Tier | Effort | Owner |
| -------------------------------------------- | ---- | ------ | ----- |
| Prompt → plan → generated `AiPatch`          | A1   | L      | S     |
| Sandbox validation pipeline with risk labels | A2   | L      | E     |
| Protected Cloud preview + approval           | A3   | L      | E     |
| Anchors, explain, revert, scope restriction  | A4   | M      | S     |
| Export patch/branch/PR; templates; eval gate | A5   | L      | S     |
| Shared sessions and builder collaboration    | V2   | M      | S     |

#### Enterprise

| Feature                                     | Tier | Effort | Owner |
| ------------------------------------------- | ---- | ------ | ----- |
| Private/dedicated runtime and VPC isolation | V2   | L      | E     |
| Compliance exports (SOC 2, HIPAA readiness) | V2   | M      | S     |
| Custom contracts, SLA, dedicated support    | V2   | S      | X     |

---

## 6. Architecture

### 6.1 Package graph

```text
@kwivajs/deploy        contracts only            → core
@kwivajs/cloud         control-plane domain      → core, deploy, data, auth, jobs, storage
@kwivajs/neon          Neon SDK, branches        → core, deploy
@kwivajs/cloudflare    edge policy (v1 slice)     → core, deploy
@kwivajs/railway       Railway adapter (if a package is justified) → core, deploy
@kwivajs/render        Render adapter            → core, deploy
@kwivajs/vercel        Vercel adapter            → core, deploy
@kwivajs/ai            patch contract, policy, providers → core, deploy
apps/cloud           console, api, worker, router entrypoints
```

Host adapters may remain config-selected engines inside `@kwivajs/deploy` until a
second host justifies a package. Never a `defineX`.

### 6.2 Process topology

```text
                 ┌─────────────────────────────┐
  browser/agent →│ Console (BFF + UI)          │
                 └──────────────┬──────────────┘
                                │ command/query API (user-scoped token)
                 ┌──────────────▼──────────────┐
                 │ Engine API                  │
                 └──────┬──────────────┬───────┘
                        │              │
                 ┌──────▼─────┐  ┌─────▼──────────┐
                 │ pg-boss    │  │ Router service │  ← *.k.app
                 └──────┬─────┘  └────────────────┘
                 ┌──────▼─────┐
                 │ Engine     │ → host adapters
                 │ workers    │ → Neon branches
                 └────────────┘
```

Four entrypoints in one codebase: `console`, `api`, `worker`, `router`.
Separate deploy units from day one; v1 may run console+api in one process.

### 6.3 Trust and data ownership

- Console authenticates the human; the Engine re-checks every policy. Console
  is never the only authorization check.
- Engine API accepts short-lived signed service tokens from Console, or
  validates the user session itself and records the human actor for audit.
- Provider credentials exist only in the Engine’s secret scope.
- Audit events record the human actor, never “the console”.
- Console can be read-only during an Engine incident; deploys continue from
  Git/CLI.

| Data                                            | Writer             | Reader                                   |
| ----------------------------------------------- | ------------------ | ---------------------------------------- |
| Deployment, artifact, preview, resource records | Engine             | Console projection                       |
| Usage counters                                  | Engine             | Console, billing                         |
| Audit events                                    | Engine             | Console                                  |
| Secrets                                         | Engine (encrypted) | Engine only; Console sees names/versions |
| User/org/member records                         | Shared domain      | Both                                     |
| UI preferences, drafts, builder chat            | Console            | Console                                  |

### 6.4 API and event contracts

- Commands: `CreateProject`, `ConnectRepository`, `CreateDeployment`,
  `CancelDeployment`, `PromoteDeployment`, `RollbackDeployment`,
  `CreateDatabaseBranch`, `ResetDatabaseBranch`, `RotateSecret`,
  `CreatePreview`, `DestroyPreview`.
- Queries: `GetDeployment`, `ListDeployments`, `GetBuildLogs`, `GetUsage`,
  `GetProject`, `ListResources`, `GetAuditEvents`.
- Events: `deployment.queued`, `build.started`, `build.completed`,
  `build.failed`, `deployment.activating`, `deployment.active`,
  `deployment.rolled_back`, `preview.created`, `preview.expired`,
  `database.branch_ready`, `secret.rotated`.
- Console consumes events over SSE first; WebSocket when the host allows.
- CLI and MCP use the same API. No privileged path.

### 6.5 Deployment state machine

`queued → building → built → validating → ready → activating → active`

Failure branches: `failed`, `cancelled`, `rolled_back`. Illegal transitions are
rejected in `@kwivajs/deploy`. Activation requires health, route, asset, and
database probes.

### 6.6 Host adapter contract

```text
plan(deployment)   → provider plan, cost estimate, capability diff
deploy(artifact)   → provider resource ids, urls, health target
status(id)         → state, urls, instances, last error
promote(deployment) → activate digest, switch hostname
rollback(deployment) → activate prior digest
destroy(resource)  → release provider resources
```

Every adapter is idempotent and reconcilable. A reconciliation worker re-reads
provider state and repairs drift.

---

## 7. Program 0 — decisions and documentation truth-up

### K0: decisions and doc truth-up

**Goal:** remove ambiguity before code. **Entry:** none.

**Cloud ADRs (block 0050–0065, proposed slots):**

- [ ] Tenancy and RBAC: `orgId` on every record, deny by default, five roles.
- [ ] Artifact and rollback: immutable OCI digest, append-only records.
- [ ] Secret envelope encryption and key custody.
- [ ] Build isolation for untrusted code.
- [ ] Capability registry and selection precedence.
- [ ] Preview lifecycle, TTL, protection, hostname scheme.
- [ ] Console/Engine boundary and service-token trust.
- [ ] Host-adapter contract and provider package ownership.
- [ ] Embedded provider accounts and resource pooling.
- [ ] Usage metering, quotas, and plan entitlements.
- [ ] Provider invisibility and error translation.
- [ ] Plan and free-tier policy.

**Bun-host ADRs (block 0110–0119):**

- [ ] Bun-host-first topology (Standard + Edge-protected).
- [ ] Runtime contract: `PORT`/`HOST`, health endpoints, start entry, asset
      manifest, graceful drain.
- [ ] `kwiva deploy:*` CLI surface.
- [ ] Host-adapter interface.
- [ ] Railway reference adapter.
- [ ] Render adapter.
- [ ] AWS adapter and enterprise deployment.
- [ ] Free-tier scale-to-zero runtime.

**AI Builder ADRs (block 0098–0107):**

- [ ] `AiPatch` artifact model.
- [ ] Forbidden-path and gate-weakening policy.
- [ ] LLM provider/SDK seal.
- [ ] Validation pipeline stages and risk labels.
- [ ] Preview approval and apply semantics.
- [ ] Session/artifact retention.
- [ ] Evaluation regression gate.
- [ ] Export model.

**Registry:**

- [ ] Amend ADR-0025 to allocate a Neon owner block from ADR-0142+.

**Documentation truth-up:**

- [ ] Banner `cloud-platform-integrations.md`: serverless waves are Cloud v2;
      D2 still applies.
- [ ] Banner `cloud.md`: this plan re-cuts the waves.
- [ ] Banner `ai-builder.md`: v1 UI target is `@kwivajs/ui`; Panel/CMS moves to
      v1.x after M12.
- [ ] Fix package lists in `cloud.md`, `ai-builder.md`, `06-package-map.md`:
      no `@kwivajs/search`, `auth-better-auth`, `mail-smtp`, `store-redis`;
      include `@kwivajs/workflows`.
- [ ] Remove phantom `kwiva neon:*`/`cloudflare:*` claims.
- [ ] Add M13 Cloud and M14 AI Builder to `00-master-plan.md`; update the
      milestone line in `AGENTS.md`; note M12 is not a v1 blocker.
- [ ] Reconcile `06-package-map.md` proposed cloud packages with v1 scope.
- [ ] Update `06-package-map.md` to describe `@kwivajs/cloud` as the shared
      control-plane domain, not a “dashboard facade”.

**New gate:**

- [ ] `test/functionality/package-manifest-truth.test.ts` compares documented
      package tables with `packages/*/package.json`.

**Exit:** every gating ADR accepted, specs agree on v1 scope, no open decision
blocks K1.

---

## 8. Program 1 — Cloud engine

### K1: `@kwivajs/deploy` contracts (M)

**Goal:** one provider-neutral contract for everything Cloud records.
**Entry:** K0.

- [ ] Scaffold `packages/deploy` with domain folders and `index.ts`:
      `project/`, `environment/`, `deployment/`, `artifact/`, `plan/`,
      `preview/`, `promotion/`, `rollback/`, `capability/`, `status/`,
      `host/`.
- [ ] Immutable records and typed IDs for project, environment, deployment,
      artifact, preview, promotion.
- [ ] Status machine from §6.5 with illegal transitions rejected.
- [ ] Capability descriptors: `runtime`, `edge`, `database`, `assets`,
      `domains`, `security`, `cache`, `storage`, `queue`, `search`,
      `realtime`, `observability`.
- [ ] Capability composition fails at plan time with actionable errors.
- [ ] Host-adapter interface from §6.6, no provider SDK.
- [ ] Export contracts from the barrel; no `defineX`.

**Constraints:** depends only on `@kwivajs/core`; no network, no provider SDK, no
database.

**Gates:** contract tests, transition table, composition tests, `graph`,
`barrel-surface`, `size-budget`, `folder-convention`, `engine-imports`.

**Exit:** contracts compile and work with in-memory fake host/capabilities.

### K2: Railway runtime and deploy CLI (L)

**Goal:** deploy a real Kwiva app to Railway as an immutable image.
**Entry:** K1.

- [ ] `@kwivajs/http`: bind `PORT` and `HOST`, add `/health/live` and
      `/health/ready`, production start entry, asset manifest hook, graceful
      drain.
- [ ] `deploy` config section (`src/config/deploy.ts`) naming the host driver
      and env/secret keys; validated by `@kwivajs/core`.
- [ ] Railway adapter behind the K1 interface; internal `createX` only.
- [ ] Generate a multi-stage non-root `Dockerfile` from the app manifest;
      build and push an OCI image (GHCR default).
- [ ] `kwiva deploy:plan`, `deploy:status`, `deploy:promote`,
      `deploy:rollback` as thin CLI wrappers.
- [ ] Spike wildcard host + TLS on Railway (or Cloudflare in front).
- [ ] Runtime contract test, Dockerfile snapshot, adapter contract test against
      a fake host.

**Exit:** the helpdesk example deploys to Railway, serves a live URL, promotes,
and rolls back to a prior digest; activation is health-gated; the wildcard
spike has a written result.

**Tripwire:** if wildcard TLS is unresolved, use path-based preview routing
before K6 rather than delaying the control plane.

### K3: Data plane (`@kwivajs/neon`) (M/L)

**Goal:** every environment and preview gets an isolated database.
**Entry:** K1 (parallel with K2).

- [ ] Scaffold `packages/neon` with `project/`, `branch/`, `connection/`,
      `storage/`, `index.ts`.
- [ ] Project and branch create/reset/delete/list; branch-per-environment and
      branch-per-preview naming.
- [ ] Resolve pooled and direct URLs; add `directUrl` additively to
      `DatabaseConfig`.
- [ ] Migrations before activation; a deployment is not activatable until its
      branch is migrated.
- [ ] Bind object storage per branch; teardown deletes branches and prefixes.
- [ ] Config validation with actionable errors.
- [ ] Tests: two concurrent previews isolated; migrate → activate → serve
      ordering; zero orphan branches after teardown.

**Exit:** isolation, ordering, and leak tests pass against a real Neon project
(with a recorded fixture for CI).

### K4: `@kwivajs/cloud` shared domain (L)

**Goal:** the control-plane domain both Console and Engine use, fully
multi-tenant. **Entry:** K1, K3.

- [ ] Scaffold `packages/cloud` with `organization/`, `project/`,
      `environment/`, `secret/`, `audit/`, `rbac/`, `capability/`,
      `hostname/`, `usage/`, `contracts/`, and `index.ts`.
- [ ] Organizations, members, roles; deny-by-default authorization for every
      record type.
- [ ] Projects and environments with slug, repository link, default branch,
      kind.
- [ ] Encrypted, environment-scoped secrets with version IDs and redacted
      diffs.
- [ ] Audit events: actor, action, target, project, environment, timestamp,
      redacted diff.
- [ ] Capability selection with documented precedence.
- [ ] Hostname registry.
- [ ] Usage meters and entitlement records (§3.7), no billing engine yet.
- [ ] Command/query contracts and event definitions consumed by Console and
      Engine.
- [ ] Control-plane migrations through `@kwivajs/data`.
- [ ] Extend root workspaces and `scripts/workspace.ts` to `apps/*`.

**Exit:** tenant-isolation tests for every record type, deny-by-default matrix,
secret-redaction corpus. Merged tests, not review notes.

### K5: Engine API, workers, orchestrator, previews (L)

**Goal:** push a branch, get a preview, promote, roll back.
**Entry:** K2, K3, K4.

- [ ] `apps/cloud` scaffold: `bootstrap/app.ts`, config sections, controllers,
      services, policies, jobs, events, `@kwivajs/auth` sessions and orgs.
- [ ] Engine API: commands/queries from §6.4, SSE log streaming, service-token
      trust.
- [ ] GitHub App connection with least-privilege scopes; webhook signature
      verification; push/PR triggers.
- [ ] pg-boss build queue; deployment status and log persistence.
- [ ] Sandboxed builder: ephemeral workspace, no control-plane or production
      credentials, egress allowlist, CPU/memory/time limits, artifact output
      only.
- [ ] Artifact store: registry reference, manifest, build report.
- [ ] Orchestrator: Neon branch → migrations → image → deploy → hostname → TTL
      → teardown.
- [ ] Promotion, rollback, preview reaper.
- [ ] Reconciliation worker for provider drift.
- [ ] Tests: sandbox policy, preview isolation, webhook forgery, failing build
      never reaches preview.

**Exit:** branch push → commit status → preview URL → promote → rollback;
untrusted code builds with no secrets reachable.

---

## 9. Program 2 — Console

### K6: Console MVP (L)

**Goal:** the browser flow over the Engine API.
**Entry:** K5.

- [ ] Console entrypoint with `@kwivajs/auth` sessions and org onboarding.
- [ ] `@kwivajs/ui` pages: projects, deployments and logs, secrets, members,
      audit, usage.
- [ ] `@kwivajs/client` typed calls to the Engine API; no direct provider or
      database access.
- [ ] Live deployment status and log tail over SSE.
- [ ] Approval inbox for AI Builder patches.
- [ ] Authorization tests for every page and API call.
- [ ] Two-project isolation in a real browser.

**Exit:** full browser flow with two projects isolated; promote and rollback
from the UI.

### K7: Router, domains, edge (M/L)

**Goal:** production hostnames and edge policy.
**Entry:** K6.

- [ ] Wildcard router: Host → project/environment/active deployment; TLS;
      preview protection; 404 for unknown hosts.
- [ ] Custom domains: add, verify, certificate status, drift detection.
- [ ] Cloudflare edge slice for Edge-protected: DNS, proxy, Access, basic WAF
      and rate limits.
- [ ] Static asset serving and cache headers.
- [ ] Health probes through the edge.
- [ ] Tests: unknown host, expired preview, cross-tenant host, origin lock.

**Exit:** `*.k.app` previews and a custom domain work end to end; Edge-protected
mode blocks unauthenticated preview access.

### K8: Database workspace (L)

**Goal:** safe database work in the Console.
**Entry:** K5.

- [ ] Schema browser from Neon branches.
- [ ] Table browser with pagination and filters.
- [ ] Read-only SQL console with statement timeout and row cap.
- [ ] Migration history and apply records.
- [ ] Branch diff, create/reset/delete.
- [ ] Backup list and confirmed restore.
- [ ] Row editor (v1.x), seed/reset (v1.x), drift detection (v1.x), query
      export (v1.x).
- [ ] Every mutation ability-checked and audited; destructive confirmation.

**Exit:** a preview role cannot read production data; destructive actions are
audited and confirmed.

### K9: Usage, plans, billing (M/L)

**Goal:** enforce Hobby/Pro/Team without a billing engine in v1.
**Entry:** K4, K6.

- [ ] Usage dashboard by project and environment.
- [ ] Quota enforcement: soft notify, hard block, grace pause; running apps
      never killed by a quota event.
- [ ] Spend limits and alerts (50/80/90%).
- [ ] Plan entitlements applied at signup and upgrade.
- [ ] Billing adapter interface; Stripe implementation in v1.x.
- [ ] Free-tier lifecycle: sleep, pause at 30 days, delete at 90 days with
      warnings and export.
- [ ] Abuse controls: verified email/GitHub, one free org, build caps, egress
      allowlist, preview auth, rate limits.

**Exit:** Hobby and Pro behave per §3.7; a quota block affects only new work.

---

## 10. Program 3 — Scale adapters and enterprise

### K10: Render and DigitalOcean adapters (L)

**Goal:** prove the host contract with two more providers.
**Entry:** K2, K5.

- [ ] Render adapter: service create/update/scale, Postgres, Key Value, env
      vars, custom domains, projects/environments, sandboxes, logs/metrics.
- [ ] DigitalOcean adapter: App Platform, MicroVMs, Managed PG, Spaces, DOCR.
- [ ] Provider resource pooling and sharding.
- [ ] Region selection and capability parity tests.
- [ ] Free-tier runtime spike: scale-to-zero behavior on each host.
- [ ] Record the free-tier capacity result in §4.5.

**Exit:** the same deployment plan runs on Railway, Render, and DO with no
change to `@kwivajs/deploy` contracts; capacity is documented per host.

### K11: AWS enterprise substrate (L)

**Goal:** private/dedicated Kwiva Cloud on AWS.
**Entry:** K5, K10.

- [ ] VPC across three AZs, private subnets, NAT, VPC endpoints.
- [ ] ECR, GitHub Actions OIDC.
- [ ] ECS Fargate task definitions and services for console/api/worker/router.
- [ ] ALB + ACM wildcard + Route 53 + CloudFront + WAF.
- [ ] RDS Postgres Multi-AZ for the control plane; Neon for customer branches.
- [ ] S3, Secrets Manager, CloudWatch, EventBridge Scheduler.
- [ ] Fargate preview tasks with Cloud Map registration; Spot for previews.
- [ ] Cost controls: Graviton, Savings Plans, budget alarms.
- [ ] Runbook + Terraform (or scripts) committed.
- [ ] Enterprise features: SSO/SCIM, audit exports, IP allow, dedicated runtime.

**Exit:** the helpdesk example runs on the AWS substrate with the same Console
and Engine behavior; the runbook is reproducible from a clean account.

---

## 11. Program 4 — AI Builder

`@kwivajs/ai` must not be created before the AI ADRs are accepted.

### A0: contracts, redaction, policy (M)

**Entry:** K1.

- [ ] Scaffold `packages/ai`: browser-safe root, `src/providers/` sealed,
      `src/eval/` subpath.
- [ ] `AiPatch` v1: files, hunks, intent, risk labels, provenance, recipe id,
      base revision.
- [ ] Redactor for secrets, tokens, connection strings, absolute paths.
- [ ] Forbidden-path policy: gates, baselines, lockfiles, `.github/**`,
      secrets, `packages/**`, generated manifests.
- [ ] `defineAiRecipe` + `kwiva make:ai-recipe`.
- [ ] LLM SDK sealed to `@kwivajs/ai/providers`.
- [ ] Eval skeleton: golden corpus format, grader interface, judge calibration.

**Exit:** hand-written patches validate; secret and gate edits rejected; the
seal proves no LLM SDK import outside `providers`; no model call is reachable
from framework runtime or `/mcp`.

### A1: context, plan, one template (L)

**Entry:** A0.

- [ ] Context from model IR, route tree, generator registry.
- [ ] Plan confirmation before generation.
- [ ] One canonical template emitting only `defineX` and `kwiva make:*`.
- [ ] Local `kwiva ai:generate` / `ai:apply`.
- [ ] Refuse unsupported constructs rather than approximating.

**Exit:** prompt → patch applies to an example and passes gates.

### A2: validation pipeline (L)

**Entry:** A1.

- [ ] Stages: schema → policy → factory/suffix/generator → typecheck → tests →
      build → functionality → bundle scan.
- [ ] Run in the sandbox; signed validation report.
- [ ] Risk labels and bounded auto-fix.
- [ ] Reject gate weakening (`@ts-ignore`, `eslint-disable`, skipped/deleted
      tests, lowered baselines, disabled gates).
- [ ] Adversarial corpus per forbidden edit.

**Exit:** malicious patch rejected at the correct stage; clean patch passes.

### A3: Cloud preview and sessions (L)

**Entry:** K5, A2.

- [ ] Builder service in `apps/cloud`.
- [ ] Immutable sessions, turns, artifacts with retention.
- [ ] Preview hook: validated patch → build → Neon branch → protected host.
- [ ] Explicit approval before applying; TTL reaper.
- [ ] Tests: no unvalidated patch previews; no unapproved patch applies.

**Exit:** prompt → protected preview → approve → promote with evidence.

### A4: iteration and anchors (M)

**Entry:** A3.

- [ ] File/symbol/route/component anchors.
- [ ] Explain mode, conflict detection, revert, scope restriction.

**Exit:** targeted follow-up edits without full regeneration.

### A5: export, evaluation, release (L)

**Entry:** A4.

- [ ] `.patch` download, branch export, draft PR, CI mirroring.
- [ ] Golden corpus, graders, judge calibration, eval regression gate.
- [ ] Cost controls, audit, docs, changesets.

**Exit:** eval regression blocks any model/prompt promotion below threshold;
AI Builder v1 released.

---

## 12. Dependency graph and critical path

```text
K0 → K1 → K2 → K3 → K4 → K5 → K6 → K7 → K8 → K9 → K10 → K11
                ↳ A0 → A1 → A2 ──────────↗ (A3 needs K5)
                                    A3 → A4 → A5
```

- **Critical path:** K0 → K1 → K2 → K3 → K4 → K5 → K6 → K7.
- A0 after K1; A1/A2 parallel with K3–K5; A3 after K5.
- **First demo:** real repo → branch push → isolated preview → promote →
  rollback. No AI Builder UI before this.

---

## 13. Milestones and definitions of done

| Milestone          | Batches                             | Definition of done                                                                                                                                 |
| ------------------ | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M13 Cloud**      | K0–K7 (+K8–K9 for the full release) | Connect a repo, preview per branch, promote, roll back, logs/audit, two orgs isolated, database workspace, plans enforced.                         |
| **M14 AI Builder** | A0–A5                               | Prompt → plan → patch → sandbox validation → protected preview → approval → apply/export, with forbidden edits rejected and eval regression gated. |
| **M15 Scale**      | K10–K11                             | Same contracts on Render, DO, and AWS; enterprise features.                                                                                        |

M12 (`@kwivajs/panel`, `@kwivajs/ui-kit`) is independent.

---

## 14. Gates

| Gate                          | Guards                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| `package-manifest-truth`      | Documented package tables match `packages/*/package.json`.                             |
| `artifact-scan`               | No secrets, connection strings, absolute paths, or timestamps in deployment artifacts. |
| `capability-composition`      | Incompatible topology fails at plan time.                                              |
| `tenant-isolation`            | Cross-org reads/writes denied for every record type.                                   |
| `preview-isolation`           | Preview data, hostnames, secrets never reach production.                               |
| `build-sandbox-policy`        | No production credentials, egress allowlist, resource limits.                          |
| `secret-redaction`            | Secret corpus redacted in logs, diffs, audit.                                          |
| `console-no-provider-imports` | Console source imports no provider package or deploy host internals.                   |
| `engine-no-ui`                | Engine source imports no UI/page modules.                                              |
| `console-api-contract`        | Console calls only documented API operations.                                          |
| `ai-patch-policy`             | Forbidden paths, factory/suffix/generator checks, no gate weakening.                   |
| `eval-regression`             | No model/prompt promotion below threshold.                                             |

All are real tests under `test/functionality/`.

---

## 15. ADR allocation

| Block     | Owner               | v1 use                                                                                                                                                             |
| --------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0050–0065 | Cloud control plane | Tenancy/RBAC, artifacts, secrets, build isolation, capabilities, previews, Console/Engine boundary, host adapter, embedded accounts, metering, invisibility, plans |
| 0110–0119 | Bun host            | Topology, runtime contract, CLI, adapter interface, Railway/Render/AWS, free-tier runtime                                                                          |
| 0098–0107 | AI builder          | Patch model, policy, seal, validation, approval, retention, eval, export                                                                                           |
| 0026–0038 | Cloudflare          | v1 edge slice; rest v2                                                                                                                                             |
| 0039–0049 | Vercel              | Console/serverless adapter only                                                                                                                                    |
| **0142+** | **Neon**            | **Missing block; allocate via ADR-0025 amendment in K0**                                                                                                           |

No ADR number is a runtime value, error code, or feature flag.

---

## 16. Deployment runbooks

These are shapes to verify against each provider’s current docs; they are not
copy-paste-final.

### 16.1 Railway + Neon + Cloudflare (v1)

```text
Cloudflare (*.k.app)
  → Railway router
  → Railway api / console / worker / cron
  → Neon (control plane + customer branches)
  → R2 / Neon Object Storage
  → GHCR
```

1. **Accounts and keys.** Railway workspace + API token; Neon org + API key;
   Cloudflare zone + API token; GHCR token.
2. **Neon.** Create the control-plane project and a customer project (or pool).
   Capture pooled and direct URLs.

   ```bash
   neonctl projects create --name kwiva-control
   neonctl branches create --project-id <id> --name preview-pr-42
   neonctl connection-string <branch-id> --pooled
   ```

3. **Image.** Multi-stage `oven/bun` Dockerfile, non-root, `PORT=3000`,
   `CMD ["bun","run","start"]`; push to GHCR tagged by digest.
4. **Railway services.** Create `console`, `api`, `worker`, `router`, `cron`
   from the image. Set health checks (`/health/ready`), restart policy,
   region, and env vars. Use private networking for service-to-service.
5. **Domains.** Attach `*.k.app` to the router service (or put Cloudflare in
   front and route the wildcard to Railway). Verify TLS.
6. **Migrations.** Run `kwiva deploy:migrate` against the direct URL as a
   pre-deploy step, never at boot.
7. **Deploy.**

   ```bash
   railway up --service api
   railway up --service worker
   railway up --service router
   railway domain
   ```

8. **Cloudflare.** Proxy the wildcard, set TLS mode, create an Access policy
   for preview hostnames, add WAF/rate rules for Edge-protected.
9. **Preview flow.** Webhook → pg-boss → Neon branch → migrate → build →
   Railway preview service → router registry → comment URL → TTL teardown.
10. **Rollback.** Re-point the service to the prior image digest; schema stays
    forward-only.

### 16.2 Render + Neon

```yaml
# render.yaml (shape)
services:
  - name: kwiva-console
    type: web
    runtime: docker
    dockerfilePath: ./Dockerfile
    healthCheckPath: /health/ready
    domains:
      - "*.k.app" # wildcard supported on all plans
  - name: kwiva-api
    type: web
    runtime: docker
    healthCheckPath: /health/ready
  - name: kwiva-router
    type: web
    runtime: docker
    dockerCommand: bun run start:router
  - name: kwiva-worker
    type: worker
    runtime: docker
    dockerCommand: bun run start:worker
  - name: kwiva-reaper
    type: cron
    schedule: "*/15 * * * *"
    dockerCommand: bun run start:reaper
```

- Use the Render API for dynamic preview services, Postgres, Key Value, env
  vars, and custom domains (all confirmed endpoints).
- Sandboxes run AI validation; web services cannot receive private traffic on
  the free plan, so previews must be paid services behind the router.
- Free instances: 750 h/workspace, sleep after 15 min, 512 MB; not a free
  end-user tier at scale.

### 16.3 Vercel (Console / serverless front)

```json
{
  "buildCommand": "bun run build",
  "installCommand": "bun install",
  "outputDirectory": "dist",
  "crons": [{ "path": "/api/cron/reaper", "schedule": "*/15 * * * *" }]
}
```

- Console and dashboard only. Deploy with `vercel deploy --prod`.
- Verify the Bun function runtime in a spike; fall back to Node-compatible
  output if unavailable.
- Deployment Protection for preview URLs; wildcard domain verification;
  environment variables per environment.
- The Engine and worker stay on Railway/AWS.

### 16.4 AWS (enterprise substrate)

```text
Route 53 + CloudFront + WAF + ACM (*.k.app)
  → ALB
    → ECS Fargate: router / api / console / worker
  → RDS Postgres (control plane) + Neon (customer branches)
  → S3 + ECR + Secrets Manager + CloudWatch + EventBridge Scheduler
```

1. **Org and account.** AWS Organizations, IAM Identity Center, one account
   per environment, budgets and anomaly alerts.
2. **VPC.** Three AZs; public subnets for ALB only; private subnets for
   Fargate and RDS; NAT; VPC endpoints for ECR, S3, Secrets Manager,
   CloudWatch.
3. **Registry and CI.** ECR; GitHub Actions OIDC role; multi-arch images.
4. **Ingress.** ACM wildcard for `*.k.app`; Route 53; ALB listener rules;
   CloudFront + WAF.
5. **Control data.** RDS Postgres Multi-AZ; Secrets Manager; PITR.
6. **Runtime.** ECS cluster, task definitions, services, autoscaling, circuit
   breaker, rollback.
7. **Previews.** Worker creates a Fargate task from the digest, registers in
   Cloud Map, updates the router registry, destroys on TTL.
8. **Schedules.** EventBridge Scheduler for the reaper and usage rollups.
9. **Observability.** CloudWatch + OTel; alarms on 5xx, restarts, queue depth,
   connections.
10. **Cost.** Graviton, Savings Plans, Spot previews, S3 lifecycle, budgets.

**Floor:** ~$145–190/mo before discounts.

---

## 17. Risks and tripwires

| Risk                                     | Tripwire                                                                                           |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Untrusted builds on the control plane    | If K5 cannot isolate the builder, stop feature work. Non-negotiable.                               |
| Retrofitting tenancy                     | `orgId` on every record from K1.                                                                   |
| Wildcard TLS/router complexity           | Spike in K2; path-based previews if unresolved.                                                    |
| Free-tier economics                      | Free apps must run on an elastic runtime; never give away always-on instances.                     |
| Render free-hour ceiling                 | Capacity is documented in §4.5; do not promise Vercel-scale free hosting on Render free instances. |
| Scope creep from the three-provider plan | Serverless adapters are v2; edge policy is the only Cloudflare v1 slice.                           |
| Missing UI foundation                    | If `@kwivajs/ui` blocks K6, ship a thin client over the same API.                                  |
| Docs drift                               | K0 truth-up is a hard gate; `package-manifest-truth` enforces it.                                  |
| ADR bottleneck                           | Write the gating ADRs first; the rest follow their batch.                                          |
| Secret leakage                           | Redaction corpus + artifact scan from K1.                                                          |
| Provider lock-in                         | All host access through `@kwivajs/deploy`; adapters replaceable.                                   |
| Console/Engine coupling                  | `console-no-provider-imports`, `engine-no-ui`, `console-api-contract`.                             |
| Embedded-account terms                   | Verify provider terms for multi-tenant resale in K0.                                               |

---

## 18. Open decisions register

Close each in its batch.

| Decision                             | Needed by | Recommendation                                                                       |
| ------------------------------------ | --------- | ------------------------------------------------------------------------------------ |
| First host for the reference adapter | K0        | Railway                                                                              |
| Second/third host order              | K0        | Render, then DigitalOcean                                                            |
| Image registry                       | K0        | GHCR; provider registries as adapters                                                |
| KMS/envelope encryption              | K0        | Environment master key + per-secret data keys; document rotation                     |
| Control-plane hosting                | K4        | Railway v1; AWS for enterprise                                                       |
| Control-plane database               | K4        | Neon for one vendor, or host-managed PG for lowest latency                           |
| Preview domain                       | K0        | `*.k.app` placeholder until the real domain exists                                   |
| Cloud user auth                      | K4        | Better Auth in `@kwivajs/auth` with organizations                                    |
| Engine API protocol                  | K1        | `@kwivajs/http` REST + `@kwivajs/client`                                             |
| Console event stream                 | K5        | SSE first, WebSocket when the host allows                                            |
| Console → Engine auth                | K4        | Short-lived service tokens with the user actor propagated                            |
| Read-model strategy                  | K5        | Materialized projections for deployment lists and usage                              |
| Four deploy units from day one       | K5        | Yes; console+api may share a process in v1                                           |
| Free-tier runtime                    | K9        | Elastic runtime (Cloud Run or MicroVMs) if free users exceed Render free-hour limits |
| AI provider/model pin                | A0        | Provider-neutral interface; pin per recipe in config                                 |
| Billing provider                     | K9        | Stripe adapter behind an interface                                                   |
| Neon project topology                | K3        | Pooled project per region initially; project per org at scale                        |
| Resource-pool sharding               | K10       | Pools per region/plan, selected by `@kwivajs/cloud`                                  |
| Embedded provider terms              | K0        | Confirm Railway/Neon/Cloudflare multi-tenant use                                     |

---

## 19. Non-goals for v1

- Vercel, Neon Functions, or Cloudflare Worker compute adapters.
- A billing or payments engine (metering and entitlements only).
- Custom domains beyond the first domain flow (v1.x fine-tuning is fine).
- Multi-region or active-active control plane.
- Panel or UI-kit dependencies in Cloud or AI Builder.
- LLM calls outside the builder service.
- A general-purpose plugin system for hosts or capabilities.
- Rewriting the existing specs instead of re-scoping them with banners.
- Promising a Vercel-scale free tier on always-on instances.

---

## 20. Execution protocol

- One batch at a time on the critical path; A1/A2 may run in parallel with
  K3–K5 only when files do not overlap.
- Each batch starts with a task-level plan (files, interfaces, TDD steps,
  commits) and ends at a review stop with evidence: tests, gate output, and a
  recorded demo.
- Every batch keeps `bun run ci` green and adds a changeset when it changes a
  published package.
- Docs update in the same batch that changes behavior; the truth gate forbids
  drift.
- A batch is done only when its exit criteria are demonstrated, not merely
  implemented.
