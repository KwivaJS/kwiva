# Architecture

**Status:** plan
**Parent:** `README.md`
**Contract:** this document replaces the provider composition in
`docs/features/cloud-platform-integrations.md` for the GCP profile.

## 1. Goals and non-goals

**Goals**

- One provider for the v1 control plane, runtime, data, edge, AI, and billing.
- The same project/environment/deployment model recorded in `docs/features/kwiva-cloud.md`.
- Edge WAF, rate limiting, bot control, and preview access without a mandatory third party.
- Dense multi-tenant hosting with a clear isolation story per plan.
- A single-region default and a multi-region profile that does not change application code.
- AI model access sealed in `@kwivajs/ai/providers`.

**Non-goals**

- Rewriting the framework runtime.
- Changing the frozen model IR.
- Replacing Kwiva auth with IAP or Google Identity.
- Supporting every Google Cloud service. The service map names the ones with a concrete job.

## 2. Tenancy and resource model

```text
Kwiva organization (billing + identity)
  └─ Kwiva project (deployment boundary, one Git repository)
       └─ Kwiva environment (production / staging / pr-<n>)
            └─ Kwiva deployment (immutable artifact)
                 ├─ Cloud Run service or pooled runtime slot
                 ├─ Cloud SQL database (or schema for pooled free tier)
                 ├─ GCS prefix
                 ├─ Secret Manager namespace
                 └─ hostname entry in the router registry
```

- A Kwiva organization maps to one GCP billing account and one or more GCP projects
  (control plane, shared runtime, tenant workloads, enterprise dedicated).
- A Kwiva project is not a GCP project. Many Kwiva projects share a GCP project; an
  enterprise tenant may get a dedicated GCP project for isolation.
- Every environment is a row in the control plane and an entry in the hostname registry.
- Every preview gets its own Cloud SQL database, GCS prefix, cache key namespace, secret
  namespace, and hostname. A preview can never read production data.

## 3. Logical architecture

```text
Browser
  │
  ▼
Global external Application Load Balancer
  ├─ Certificate Manager (wildcard *.k.app, customer domains)
  ├─ Cloud Armor (WAF, rate limits, bot management, geo)
  ├─ Cloud CDN (static assets)
  └─ IAP (console, staging, preview access)
        │
        ├──▶ cloud-router      hostname → project/env/deployment
        ├──▶ cloud-console     dashboard, API
        └──▶ ai-builder        prompt → AiPatch → preview
                │
                ▼
        ┌──────────────────────────────────────────────┐
        │  Runtime pool / dedicated tenant runtimes     │
        │  Cloud Run services (Bun, long-lived)         │
        └───────────────┬──────────────────────────────┘
                        │
   ┌────────────────────┼─────────────────────────────┐
   ▼                    ▼                             ▼
Cloud SQL Postgres   Memorystore (Valkey)        Cloud Storage
(control + tenant)   (cache, KV, locks)          (artifacts, assets,
   │                                              uploads, logs)
   ▼
Secret Manager · Cloud KMS · BigQuery

Async plane: Pub/Sub · Cloud Tasks · Cloud Scheduler · Eventarc · Workflows
Delivery plane: Artifact Registry · Cloud Build · Cloud Deploy · Binary Authorization
Observability: Cloud Logging · Monitoring · Trace · Error Reporting · Profiler
```

## 4. Service map

| Layer         | v1 core                                                                                             | Later                                                             |
| ------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Governance    | Resource Manager folders, IAM, Org Policy, Billing budgets, Cloud Audit Logs, Cloud Asset Inventory | Security Command Center Premium, Assured Workloads                |
| Network       | Shared VPC, subnets, Cloud NAT, Private Google Access, Private Service Connect, Cloud DNS           | Cloud Interconnect, Network Connectivity Center                   |
| Edge          | Global external Application Load Balancer, Certificate Manager, Cloud Armor, Cloud CDN, IAP         | Cloud Armor Adaptive Protection, reCAPTCHA Enterprise bot scoring |
| Runtime       | Cloud Run services, Cloud Run worker pool, Cloud Run jobs                                           | GKE Autopilot + GKE Sandbox (gVisor) for the AI sandbox           |
| Data          | Cloud SQL for PostgreSQL, Memorystore for Valkey, Cloud Storage, Secret Manager, Cloud KMS          | AlloyDB, Spanner                                                  |
| Delivery      | Artifact Registry, Cloud Build, Cloud Deploy, Binary Authorization, Artifact Analysis               | Software Delivery Shield                                          |
| Async         | Pub/Sub, Cloud Tasks, Cloud Scheduler, Eventarc, Workflows                                          | Managed Service for Apache Kafka                                  |
| AI            | Vertex AI Gemini, Model Garden, text embeddings, Model Armor, Sensitive Data Protection             | Agent Engine, Vector Search, Imagen/Veo                           |
| Analytics     | BigQuery billing export, usage events, Looker Studio                                                | Customer usage API                                                |
| Observability | Cloud Logging, Monitoring, Trace, Error Reporting, Profiler, Uptime checks                          | Managed Service for Prometheus, Grafana                           |

## 5. Control plane and data plane

**Control plane (`cloud-api`)**

- Projects, environments, members, roles, secrets metadata, domains, deployment records.
- Hostname registry: `hostname → project + environment + active deployment`.
- Billing, quotas, usage aggregation.
- Runs as a Cloud Run service with `min-instances=1`, internal ingress only.

**Hostname router (`cloud-router`)**

- One job: parse `Host`, look up the registry, forward to the active deployment.
- Must be the only public entry point for tenant traffic.
- Caches the registry in memory with a short TTL and subscribes to invalidation events.

**Runtime**

- Pooled runtime: one Cloud Run service serves many Free/Pro tenants with per-tenant
  worker isolation and a hostname-derived tenant context.
- Dedicated runtime: one Cloud Run service per Team/Agency/Enterprise environment, with
  `min-instances` set by the plan.
- Worker pool: always-on scheduler, queue consumers, preview reaper, and usage rollups.
- Jobs: build, migrate, provision, destroy, sandbox, export.

**Data plane**

- Cloud SQL is the system of record for the control plane and tenant data.
- Memorystore holds cache, KV, locks, and rate-limit counters.
- GCS holds build artifacts, static assets, uploads, and log exports.
- Secret Manager holds every credential; no secret is ever in an artifact or env file.

## 6. Edge

- One public zone for the managed domain, plus one zone per customer domain delegated
  to Google Cloud DNS.
- Wildcard `*.k.app` and `k.app` certificates through Certificate Manager DNS
  authorization. Customer domains get per-domain certificates.
- Cloud Armor policy hierarchy: an org-level policy for baseline OWASP rules and a
  project-level policy for product rules.
- Cloud Armor rules:
  - preconfigured WAF: XSS, SQLi, LFI, RCE, scanner detection, protocol attacks;
  - rate limits on `/auth/*`, `/mcp`, `/admin`, and per-host global limits;
  - geo restrictions per organization where enabled;
  - preview hostnames behind IAP, not just a WAF rule.
- Cloud CDN caches hashed static assets only. Dynamic responses are not cached.
- The origin is hardened: Cloud Run ingress is `internal-and-cloud-load-balancing`, and the
  app verifies the trusted proxy chain. `trustProxy` is set to the exact hop count.
- Customer-connected Cloudflare is a supported **optional** mode: the customer points
  Cloudflare at the GCP load balancer, and Kwiva configures origin allowlisting for
  Cloudflare IP ranges. In that mode the customer owns the outer edge, and Kwiva's Cloud
  Armor policy remains active behind it.

## 7. Data

- **Cloud SQL for PostgreSQL, Enterprise Plus**, one primary instance per region for the
  control plane, and separate instances for tenant workloads.
- Production environments use a protected database and a regional (HA) instance for
  Enterprise; non-production uses zonal.
- Previews use a database created from a template or dump/restore, with a mandatory TTL
  and a reaper. There is no copy-on-write branch. The trade-off is accepted in `README.md`
  D3; the mitigation is short preview life and per-plan preview caps.
- Schemas are migrated with expand/contract, forward-only. Migrations run as a Cloud Run
  job over the direct (non-pooler) connection before a deployment is activated.
- Cloud Storage uses uniform bucket-level access, CMEK, object versioning for artifacts,
  and lifecycle rules for preview prefixes.
- Memorystore is namespaced by tenant and environment. No production state is
  instance-local.
- BigQuery receives billing export, usage events, AI token events, and audit exports.

## 8. Runtime topology

| Workload                              | Primitive                 | Scaling        | Why                                             |
| ------------------------------------- | ------------------------- | -------------- | ----------------------------------------------- |
| `cloud-api`                           | Cloud Run service         | min 1, max 20  | Always-on control plane, instance-based billing |
| `cloud-router`                        | Cloud Run service         | min 1, max 50  | Latency-critical, public through the LB only    |
| `cloud-console`                       | Cloud Run service         | min 0, max 10  | Dashboard traffic is spiky                      |
| `ai-builder`                          | Cloud Run service         | min 0, max 20  | Request-driven model calls                      |
| pooled tenant runtime                 | Cloud Run service         | min 0, max 100 | Free/Pro density                                |
| dedicated tenant runtime              | Cloud Run service per env | min 0 or 1     | Team/Agency/Enterprise                          |
| worker                                | Cloud Run worker pool     | fixed 1–4      | Scheduler, queue, reaper, metering              |
| build / migrate / provision / destroy | Cloud Run jobs            | per execution  | Bounded, retryable                              |
| AI sandbox                            | GKE Autopilot + Sandbox   | per pod        | Untrusted generated code                        |

Cloud Run services use request-based billing unless they are always-on, in which case
instance-based billing is cheaper. Worker pools are always-on by nature.

## 9. Delivery pipeline

```text
GitHub push / PR
  → webhook (Cloud Run) → Pub/Sub deployment.requested
  → Cloud Tasks (idempotency key = deployment id)
  → Workflows: plan → build → scan → migrate → deploy → verify → promote
       ├─ Cloud Build: image build, SBOM, Artifact Analysis
       ├─ Binary Authorization: only attested images run
       ├─ Cloud Deploy: dev → staging → prod with approval
       └─ Cloud Run: deploy service/job, poll readiness
  → cloud-api records status; Cloud Monitoring alerts on failure
```

- The artifact is built once and promoted. Rollback reactivates a prior Cloud Run
  revision; database changes remain forward-only.
- Every deployment carries a Kwiva deployment ID, propagated to logs and traces.

## 10. AI architecture

See `ai-platform.md` for the full design. The short version:

```text
cloud-console / ai-builder
  → @kwivajs/ai (recipes, AiPatch contracts, validation)
  → @kwivajs/ai/providers (Vertex AI Gemini, Model Garden, BYO keys)
  → Vertex AI
  → Model Armor + Sensitive Data Protection
  → BigQuery token metering
```

No model call exists in `@kwivajs/core`, `@kwivajs/mcp`, or app runtime code.

## 11. Multi-region profile

**Default: single region.** One primary region holds the control plane, Cloud SQL primary,
Cloud Run services, Vertex AI endpoint, and GCS bucket.

**Multi-region (Enterprise add-on):**

| Concern        | Single region                 | Multi-region                                          |
| -------------- | ----------------------------- | ----------------------------------------------------- |
| Edge           | Global LB, one region backend | Global LB, backends in 2+ regions, failover           |
| Control plane  | 1 Cloud Run service           | Active-passive or active-active with stateless API    |
| Database       | Cloud SQL zonal/HA            | Primary + cross-region read replica; planned failover |
| Object storage | Regional bucket               | Dual-region or multi-region bucket                    |
| Cache          | Memorystore in region         | Per-region cache, rebuildable                         |
| AI             | Regional Vertex endpoint      | Global endpoint or per-region endpoints               |
| Secrets        | Regional Secret Manager       | Replicated secrets                                    |
| Cost           | Baseline                      | Roughly 1.6–2.2× baseline                             |

- Data residency is an organization setting: pin tenant data to a region, and keep the
  control plane record of that pin.
- Failover is a Cloud DNS / load-balancer backend decision plus a Cloud SQL promotion.
  It is a runbook action, not automatic, until proven.

## 12. Capacity and density model

```text
runtime vCPU-seconds = Σ instances × vCPU × uptime seconds
database hours       = Σ instance vCPU-hours + memory-hours
preview databases    = live previews
hostnames            = production + named environments + live previews
GCS                  = artifacts + assets + uploads + log export
```

- Pooled Free/Pro tenants share runtime instances; their marginal cost is database,
  storage, and egress.
- Team tenants get a dedicated service with `min-instances=0`; Enterprise gets
  `min-instances=1`.
- The preview cap is the main density lever. It is enforced per plan and reaped hourly.
- Quotas to request before launch: Cloud Run services and instances, Cloud SQL instances
  and connections, regional external IP addresses, Vertex AI requests per minute, and
  Certificate Manager certificates.

## 13. Failure modes

| Failure                   | Detection                        | Behavior                                                         | Recovery                                     |
| ------------------------- | -------------------------------- | ---------------------------------------------------------------- | -------------------------------------------- |
| Router region down        | LB health check                  | LB shifts to healthy backend region (multi-region)               | Automatic; verify registry cache             |
| Cloud SQL primary down    | Cloud SQL metrics, readiness     | Deployments fail closed; traffic serves read-only where possible | HA failover or promote replica               |
| Vertex AI quota exhausted | AI error rate alert              | Builder queues or falls back to a cheaper model                  | Raise quota, retry with backoff              |
| Certificate renewal fails | Certificate Manager status       | Existing cert serves until expiry                                | Re-run DNS auth, alert 30 days before expiry |
| WAF false positive        | Cloud Armor logs, support ticket | Rule preview mode before enforce                                 | Tune rule, add exception                     |
| Preview database leak     | Reaper alarm on count            | New previews blocked                                             | Run reaper, raise cap, investigate           |
| Bad deployment            | Health probes, error rate        | Cloud Deploy stops; rollback to prior revision                   | `gcloud run services update-traffic`         |
| Secret rotation error     | Deployment failure               | Old version remains active                                       | Roll back secret version                     |
