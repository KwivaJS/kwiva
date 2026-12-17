# Migration to the GCP Profile

**Status:** plan
**Parent:** `README.md`
**Scope:** replacing the three-provider Cloud plan (Railway + Neon + Cloudflare/Vercel) with the
GCP profile, the ADR backlog, and the phased cutover.

## 1. What this replaces

| Source document                                | Recorded decision                      | GCP profile                                    |
| ---------------------------------------------- | -------------------------------------- | ---------------------------------------------- |
| `docs/features/cloud-platform-integrations.md` | Neon + Cloudflare + Vercel composition | Cloud SQL + Cloud Armor + Cloud Run            |
| `docs/plans/cloud-ai-builder.md`               | Railway reference host                 | Cloud Run services, worker pools, jobs         |
| `docs/plans/cloud-ai-builder.md` D2            | Cloudflare owns the production edge    | Cloud Armor owns the edge; Cloudflare optional |
| `docs/plans/cloud-ai-builder.md`               | Neon branch per preview                | Database per preview + reaper                  |
| `docs/features/vercel.md`                      | Vercel console/serverless seams        | Cloud Run console and jobs                     |
| `docs/integrations/cloudflare.md`              | Cloudflare as the edge engine          | Optional customer-connected edge               |
| `docs/integrations/neon.md`                    | Neon as the data plane                 | Cloud SQL                                      |
| `docs/integrations/bun-host.md`                | Railway as the reference Bun host      | Cloud Run                                      |

Until the ADRs are accepted, the old documents remain the recorded plan. This document is the
proposal, not a retroactive rewrite.

## 2. Capability mapping

| Capability              | Old provider                      | GCP replacement                             | Gap                                                       |
| ----------------------- | --------------------------------- | ------------------------------------------- | --------------------------------------------------------- |
| Edge TLS and DNS        | Cloudflare                        | Certificate Manager + Cloud DNS + global LB | None                                                      |
| WAF and rate limits     | Cloudflare WAF                    | Cloud Armor                                 | Fewer turnkey managed rules; more rule ownership          |
| Preview access          | Cloudflare Access                 | IAP                                         | Google identity for teams; external users need Kwiva auth |
| Bot control / Turnstile | Cloudflare                        | reCAPTCHA Enterprise                        | Different integration                                     |
| Edge cache              | Cloudflare CDN                    | Cloud CDN                                   | Comparable for static assets                              |
| Postgres branching      | Neon                              | Cloud SQL + database per preview            | No copy-on-write; slower provisioning, higher storage     |
| Connection pooling      | Neon pooler                       | Cloud SQL connector + app pool              | Must size pools to instance connections                   |
| Object storage          | R2 / Blob                         | GCS                                         | None                                                      |
| Cache / KV              | Upstash / Cloudflare KV           | Memorystore                                 | No serverless free tier                                   |
| Compute                 | Railway / Vercel / Neon Functions | Cloud Run services, worker pools, jobs      | None for containers                                       |
| Jobs and cron           | pg-boss / platforms               | Pub/Sub, Cloud Tasks, Scheduler, Workflows  | More services, more control                               |
| AI gateway              | Vercel AI Gateway / Workers AI    | Vertex AI Gemini + Model Garden             | Stronger models, narrower third-party catalog             |
| Logs and traces         | Platform logs                     | Cloud Logging, Monitoring, Trace            | Stronger, but more setup                                  |
| Customer edge           | Mandatory Cloudflare              | Optional customer-connected Cloudflare      | Preserved as a BYO mode                                   |

## 3. ADR backlog

Each ADR should be short: context, decision, consequences. Proposed decisions:

### ADR-0xx: Google Cloud as the v1 Cloud substrate

**Context:** The three-provider plan needs three accounts, three IAM models, and three credit
applications. GCP offers the edge, compute, data, AI, and credits in one place.
**Decision:** Kwiva Cloud v1 runs on Google Cloud. Other providers are deployment targets for
customer apps, not the control plane.
**Consequences:** Rewrites the provider composition. Keeps the Kwiva project/environment model.

### ADR-0xx: Cloud Armor as the required edge

**Context:** D2 makes Cloudflare mandatory. Customers may still want Cloudflare.
**Decision:** Cloud Armor is the required edge. A customer may connect Cloudflare in front as
an optional mode, with origin allowlisting for Cloudflare ranges. Kwiva's Armor policy remains
active behind it.
**Consequences:** Supersedes D2. Adds a BYO-edge mode to the domain settings.

### ADR-0xx: Cloud SQL and database-per-preview

**Context:** Neon's copy-on-write branches are the cheap preview primitive. Cloud SQL has
clones and backups, not branches.
**Decision:** Use Cloud SQL PostgreSQL. Each preview gets its own database from a template or
dump, with a TTL, a reaper, and a per-plan cap. Production uses a protected database and HA.
**Consequences:** Accepts slower provisioning and higher storage in exchange for one provider.
Revisit if preview density becomes the bottleneck.

### ADR-0xx: `@kwivajs/gcp` and the engine seal

**Context:** Google Cloud SDKs must not leak into app code.
**Decision:** Add `@kwivajs/gcp` as the sole owner of Google Cloud management SDKs (Run, SQL,
Storage, Secret Manager, Pub/Sub, KMS). Vertex AI SDK imports stay in `@kwivajs/ai/providers`.
**Consequences:** Update `test/functionality/engine-imports.test.ts` and the package map.

### ADR-0xx: `@kwivajs/ai` on Vertex AI

**Context:** `@kwivajs/ai` is proposed and does not exist. Model access must be sealed.
**Decision:** Implement `@kwivajs/ai/providers` with Vertex AI Gemini first, Model Garden and BYO
keys second. Evaluation is a release gate.
**Consequences:** Ties the AI layer to GCP for v1. Keep the provider interface generic.

### ADR-0xx: multi-region and data residency

**Context:** Enterprise customers need region choice and failover.
**Decision:** Single region by default. Multi-region is an Enterprise profile: global LB,
regional Cloud Run backends, Cloud SQL cross-region replica, dual-region GCS, and a documented
promotion runbook.
**Consequences:** Roughly doubles infrastructure cost for that profile.

## 4. Phases

| Phase | Work                                                                        | Exit criteria                                       |
| ----- | --------------------------------------------------------------------------- | --------------------------------------------------- |
| M0    | Accept the six ADRs; update the decision log                                | ADRs merged                                         |
| M1    | GCP bootstrap: projects, IAM, network, quotas                               | `deployment-runbook.md` Phases 0–4 pass             |
| M2    | Deploy `cloud-api`, `cloud-router`, worker, migrate job on Cloud Run        | Health checks pass; a test project deploys          |
| M3    | Cloud SQL tenant model: database per environment/preview, reaper            | Preview isolation test passes; reaper holds the cap |
| M4    | Edge: global LB, Certificate Manager, Cloud Armor, IAP, Cloud CDN           | WAF and IAP tests pass; `*.k.app` serves            |
| M5    | AI: `@kwivajs/ai` contracts, Vertex adapter, eval harness, Model Armor, DLP | Eval baseline; patch → preview → approve works      |
| M6    | Pricing and metering: BigQuery events, plan gates, spend caps               | Invoice line per org matches the meters             |
| M7    | Multi-region profile                                                        | Planned failover tested with RTO/RPO recorded       |
| M8    | Decommission the old providers                                              | DNS cut over; old data retained read-only 30 days   |

## 5. Data migration

```text
1. Freeze writes on the source (maintenance window or read-only mode).
2. pg_dump --format=custom --no-owner --no-privileges from the source.
3. Restore into Cloud SQL over the private IP.
4. Run the schema drift check: migration history vs live schema.
5. Run row-count and checksum comparison per table.
6. Rotate database credentials; store in Secret Manager.
7. Switch the connection secret; deploy the new revision.
8. Verify reads and writes; unfreeze.
9. Keep the source read-only for 30 days; export remaining data on request.
```

- Object storage migration uses Storage Transfer Service.
- Secrets are re-created, not copied as plaintext.
- BigQuery historical usage is exported from the old provider where possible; otherwise it is
  archived as files.
- A dry run on staging is mandatory before production.

## 6. Edge cutover

1. Lower the DNS TTL to 300 seconds one week before.
2. Deploy the GCP LB and verify with a test hostname.
3. Move non-production hostnames first.
4. Move `k.app` and the wildcard.
5. Keep the old edge configuration available for 7 days.
6. Customer-connected Cloudflare: document allowlisting and the client-IP chain; test with a
   customer before announcing.

## 7. Rollback

- DNS: keep the old edge records in a saved zone file; TTL 300 seconds.
- Data: the old database stays read-only for 30 days; a rollback window is 14 days.
- Application: Cloud Run revisions allow instant traffic rollback.
- After 30 days the old provider is decommissioned and rollback becomes a restore, not a switch.
- Rollback is a P1 decision with a data-loss statement, because writes after cutover would be lost.

## 8. Risks

| Risk                                    | Impact                   | Mitigation                                                               |
| --------------------------------------- | ------------------------ | ------------------------------------------------------------------------ |
| Preview DB provisioning is slow         | Bad developer experience | Template databases, warm pools, async provisioning, clear status         |
| Cloud SQL cost higher than Neon         | Margin                   | HA only where paid, per-preview caps, CUDs, right-size                   |
| WAF rules are harder than Cloudflare    | Security gaps            | Start with preconfigured WAF, log-only tuning, review cadence            |
| IAP does not fit external preview users | Friction                 | Kwiva auth for external users; IAP for the team                          |
| No Cloudflare in front                  | Different DDoS posture   | Cloud Armor + Google front end; BYO Cloudflare mode                      |
| GCP credits expire                      | Cash burn                | Track expiry; price for positive margin                                  |
| Engine seal violation                   | Gate failure             | `@kwivajs/gcp` + `@kwivajs/ai/providers` ownership                       |
| Multi-region failover untested          | False confidence         | Quarterly failover game day                                              |
| Vendor concentration                    | Platform risk            | Keep the provider-neutral seams; do not delete the old adapters until M8 |

## 9. Open questions

1. Is `k.app` the production domain, or a placeholder for a customer-facing domain?
2. Does the old Neon/Cloudflare code stay as an optional adapter after M8, or is it deleted?
3. Which team owns the WAF rule lifecycle?
4. Is multi-region sold as an add-on or included in Enterprise?
5. What is the cutover date, and does it need a customer notice?
