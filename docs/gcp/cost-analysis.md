# Cost Analysis

**Status:** plan
**Parent:** `README.md`
**Scope:** unit prices, baseline cost, scale scenarios, margins, and credit strategy for Kwiva Cloud on GCP.

Prices were read from Google Cloud pricing pages on 2026-12-15 for `us-central1`, USD, list
price, no committed use discounts. They change. Re-run the model before committing to a plan.

## 1. Method

```text
monthly cost = Σ (resource quantity × unit price)
margin       = (revenue − infrastructure cost − payment/support cost) / revenue
```

- Infrastructure cost only. It excludes salaries, model training, marketing, and payment fees.
- Every scenario states its assumptions. A number without its assumption is not a forecast.
- Conservative choices: no CUDs, no sustained-use discounts, no free tier except where noted.

## 2. Unit prices

### 2.1 Cloud Run (`cloud.google.com/run/pricing`)

| Resource                                          | Price                 | Notes                   |
| ------------------------------------------------- | --------------------- | ----------------------- |
| Services, request-based, CPU active               | $0.000024 / vCPU-s    | Free: 180k vCPU-s/mo    |
| Services, request-based, memory active            | $0.0000025 / GiB-s    | Free: 360k GiB-s/mo     |
| Services, request-based, requests                 | $0.40 / 1M            | Free: 2M/mo             |
| Services, request-based, idle min instance CPU    | $0.0000025 / vCPU-s   | For `min-instances`     |
| Services, request-based, idle min instance memory | $0.0000025 / GiB-s    | For `min-instances`     |
| Services, instance-based, CPU                     | $0.000018 / vCPU-s    | Always-allocated CPU    |
| Services, instance-based, memory                  | $0.000002 / GiB-s     | Always-allocated CPU    |
| Worker pools, CPU                                 | $0.000011244 / vCPU-s | Free: 384,204 vCPU-s/mo |
| Worker pools, memory                              | $0.000001235 / GiB-s  | Free: 728,744 GiB-s/mo  |
| Jobs, CPU                                         | $0.000018 / vCPU-s    | Free: 240k vCPU-s/mo    |
| Jobs, memory                                      | $0.000002 / GiB-s     | Free: 450k GiB-s/mo     |

Google's published examples: 10M requests at 400 ms with 1 vCPU/512 MiB and concurrency 20
costs $13.69/mo; a worker pool at 1 vCPU/512 MiB for a month is listed at $11.61/mo. The raw
list-price multiplication for that worker pool gives a higher figure, so treat $12–32/mo as
the worker range and confirm in the pricing calculator.

### 2.2 Cloud SQL (`cloud.google.com/sql/pricing`)

| Resource        | Price (Enterprise Plus, C4)                 |
| --------------- | ------------------------------------------- |
| vCPU            | $0.054 / vCPU-hour                          |
| Memory          | $0.009 / GiB-hour                           |
| HA vCPU         | $0.108 / vCPU-hour                          |
| HA memory       | $0.018 / GiB-hour                           |
| SSD storage     | $0.000232877 / GiB-hour (≈ $0.17/GiB-month) |
| HA SSD storage  | $0.000465753 / GiB-hour (≈ $0.34/GiB-month) |
| Backups         | $0.000109589 / GiB-hour (≈ $0.08/GiB-month) |
| Internet egress | $0.19 / GiB                                 |

A 2 vCPU / 8 GiB Enterprise Plus instance is $0.18/hour ≈ **$131/mo**; HA is ≈ **$263/mo**.
Add storage and backups.

### 2.3 Vertex AI Gemini (`cloud.google.com/vertex-ai/generative-ai/pricing`)

Prices per 1M tokens, global endpoint, examples from the December 2026 table:

| Model class                                 | Input | Output |
| ------------------------------------------- | ----- | ------ |
| Gemini 4 Hydrogen                           | $1.50 | $7.50  |
| Gemini 4 Neon                               | $3.00 | $15.00 |
| Gemini 3.8 Flash (intro through 2026-12-31) | $0.75 | $3.75  |
| Gemini 3.8 Flash (from 2027-01-01)          | $1.50 | $7.50  |
| Gemini 3.5 Flash-Lite                       | $0.30 | $2.50  |

Embeddings are priced separately; check the embedding table before setting a RAG budget.

### 2.4 Cloud Armor (`cloud.google.com/armor/pricing`)

| Resource                           | Price                                                          |
| ---------------------------------- | -------------------------------------------------------------- |
| Standard, requests (global policy) | $0.75 / 1M                                                     |
| Standard, security policy          | $0.006849315 / hour ≈ $5/mo                                    |
| Standard, each rule                | $0.001369863 / hour ≈ $1/mo                                    |
| Enterprise Paygo                   | $0.273972603 / hour ≈ $200/mo, includes protected resources    |
| Enterprise Annual                  | $4.109589041 / hour ≈ $3,000/mo, up to 100 protected resources |
| Data processing (Enterprise)       | $0.05–0.075 / GiB                                              |

For v1, Cloud Armor Standard is enough: roughly $20/mo for 8 rules and 10M requests.

## 3. Metering

- BigQuery receives the Cloud Billing export and the product usage events.
- Every billable action emits an event: `org_id`, `project_id`, `environment_id`,
  `meter`, `quantity`, `unit`, `occurred_at`, `deployment_id`.
- Meters: runtime vCPU-s, memory GiB-s, DB vCPU-h, DB storage GiB-h, GCS GiB-h,
  egress GiB, edge requests, build minutes, AI tokens, log GiB, region count.
- A nightly rollup writes invoice lines per organization. The dashboard shows the current
  estimate and the projected month.
- Cost allocation tags: `org`, `project`, `environment`, `plan`, `region`.

## 4. Baseline: single region, low traffic

Assumptions: one control-plane API (2 vCPU/2 GiB, min 1), one router (1 vCPU/512 MiB, min 1),
one worker pool (1 vCPU/512 MiB), console and AI builder at scale-to-zero, one Cloud SQL
control instance (2 vCPU/8 GiB, zonal, 100 GiB), one tenant instance (same), 1 GiB Memorystore,
1 load balancer, 10M edge requests, 100 GiB GCS, 100 GiB logs, modest Gemini use.

| Line                                   | Calculation                                             | Monthly    |
| -------------------------------------- | ------------------------------------------------------- | ---------- |
| cloud-api (instance-based)             | 2 × 2.628M × $0.000018 + 2 × 2.628M × $0.000002         | $105       |
| cloud-router                           | 1 × 2.628M × $0.000018 + 0.5 × 2.628M × $0.000002       | $50        |
| worker pool                            | 1 × 2.628M × $0.000011244 + 0.5 × 2.628M × $0.000001235 | $32        |
| console + ai-builder (bursty)          | request-based, ~$0.000024 × 200k vCPU-s                 | $15        |
| Cloud SQL control                      | $131 compute + $17 storage + $8 backup                  | $156       |
| Cloud SQL tenant                       | same                                                    | $156       |
| Memorystore                            | 1 GiB basic, assumption                                 | $40        |
| Load balancer                          | forwarding rule + processing, assumption                | $25        |
| Cloud Armor                            | $5 policy + $8 rules + $7.50 requests                   | $21        |
| Cloud NAT                              | gateway + processing, assumption                        | $32        |
| GCS                                    | 100 GiB × $0.02                                         | $2         |
| Artifact Registry                      | 20 GiB × $0.10                                          | $2         |
| Cloud Logging                          | 100 GiB, 50 free, $0.50/GiB                             | $25        |
| Gemini (builder)                       | 20M input + 4M output on Flash intro                    | $30        |
| DNS, Pub/Sub, Tasks, Secrets, BigQuery | small                                                   | $20        |
| **Total**                              |                                                         | **≈ $763** |

Lean variant: one Cloud SQL instance for control and tenants, worker at the low end, no
separate tenant instance → **≈ $550/mo**.

## 5. Production HA

Changes: Cloud SQL HA on both instances (+$149 each), a second router instance, higher
Cloud Armor traffic, log retention, and an on-call support plan.

| Line                                     | Monthly            |
| ---------------------------------------- | ------------------ |
| Baseline                                 | $763               |
| Cloud SQL HA × 2                         | +$298              |
| Extra router/API headroom                | +$100              |
| Logs and traces at 10× traffic           | +$75               |
| Enhanced support (if not credit-covered) | +$100–1,000        |
| **Total**                                | **≈ $1,250–2,200** |

## 6. Multi-region

Add a second region for Cloud Run, a cross-region Cloud SQL replica, dual-region GCS,
and cross-region egress.

| Line                                            | Monthly            |
| ----------------------------------------------- | ------------------ |
| HA single region                                | $1,250             |
| Second-region Cloud Run services                | +$250              |
| Cloud SQL read replica (2 vCPU/8 GiB + storage) | +$160              |
| Dual-region GCS premium                         | +$10               |
| Cross-region egress and LB processing           | +$100              |
| **Total**                                       | **≈ $1,770–2,800** |

Use 1.6–2.2× the single-region figure as the planning range.

## 7. Per-tenant marginal cost

| Tenant type                  | Components                                                | Marginal cost/mo |
| ---------------------------- | --------------------------------------------------------- | ---------------- |
| Pooled Free/Pro              | DB storage + compute share + storage + AI + edge          | **$5–7**         |
| Dedicated Team (min 0)       | Runtime idle/warm + 50 GB DB + 250 GB storage + AI + edge | **$50–60**       |
| Dedicated Enterprise (min 1) | Always-on runtime + HA DB + region + support              | **$300–500**     |

The dedicated runtime dominates. That is why Free/Pro are pooled and Team/Enterprise are
dedicated.

## 8. Scale scenarios and margin

Price assumptions from `pricing-plans.md`: Pro $29, Team $149, Agency $349.

| Scenario                       | Revenue/mo | Infra/mo                             | Gross margin |
| ------------------------------ | ---------- | ------------------------------------ | ------------ |
| 10 Team orgs                   | $1,490     | $763 + 10 × $55 = $1,313             | **12%**      |
| 100 Pro projects               | $2,900     | $763 + 100 × $6 = $1,363             | **53%**      |
| 100 Team orgs                  | $14,900    | $763 + 100 × $55 = $6,263            | **58%**      |
| 100 Pro + 100 Team + 10 Agency | $21,290    | $763 + $600 + $5,500 + $550 = $7,413 | **65%**      |
| 1,000 Pro projects             | $29,000    | $763 + $6,000 = $6,763               | **77%**      |

Interpretation: the fixed platform baseline is the enemy at small scale. It takes roughly
20–30 paying Team orgs before the platform is comfortably profitable. Startup credits bridge
that period. The margin improves with pooled density, not with price increases.

## 9. AI credit economics

```text
blended cost per 1M tokens = input_share × input_price + output_share × output_price
credit price               = $0.01 per 1,000 tokens = $10 per 1M
```

At 80% input / 20% output:

| Model                        | Blended cost/1M | Cost per credit | Margin at $0.01 |
| ---------------------------- | --------------- | --------------- | --------------- |
| Flash intro ($0.75/$3.75)    | $1.35           | $0.00135        | 86%             |
| Flash standard ($1.50/$7.50) | $2.70           | $0.00270        | 73%             |
| Hydrogen ($1.50/$7.50)       | $2.70           | $0.00270        | 73%             |
| Neon ($3.00/$15.00)          | $5.40           | $0.00540        | 46%             |

Route high-volume recipes to Flash or Flash-Lite. Reserve Neon for planning and hard patches.
A 46% margin on Neon is acceptable only when the plan's base fee covers the rest.

## 10. Credit strategy

| GCP program                  | Value                 | Fit                           |
| ---------------------------- | --------------------- | ----------------------------- |
| Google Cloud free trial      | $300 / 90 days        | First experiments             |
| Google for Startups Start    | $2,000 / 1 year       | Pre-funding, MVP              |
| Google for Startups Scale    | $200,000 over 2 years | Funded startup                |
| Google for Startups Scale AI | $350,000 over 2 years | AI-first product using Gemini |

- The Scale/AI credits cover first-party Google Cloud services, including Gemini on Vertex AI.
  Third-party models in Model Garden are billed directly and are not covered.
- At the $763/mo baseline, $200k covers roughly 20 years of idle platform, but credits expire
  in two years and usage grows. Plan for 2 years of HA multi-region plus AI: roughly
  $2,000/mo × 24 = $48,000, well inside a $200k award.
- Credits do not reduce the customer price. They fund the loss-leading period and the free tier.
- Track credits in the same spreadsheet as cash burn; they are a non-cash asset with an expiry.

## 11. Cost controls

- Budgets at 50/75/90/100% for each GCP project and the billing account.
- Hard quotas on Cloud Run max instances, Cloud SQL size, Vertex AI tokens per org.
- Per-tenant spend caps enforced by the control plane, not only by GCP budgets.
- Preview reaper every hour; preview TTL by plan.
- GCS lifecycle: preview prefixes 7 days, artifacts nearline after 30 days.
- Log exclusion for health checks and static assets; 30-day retention for app logs.
- CUDs once the always-on baseline is stable: Cloud Run CUD or Compute Flexible CUD,
  Cloud SQL 1-year commitments.
- Scale-to-zero for everything that is not the control plane, router, or worker.

## 12. Sensitivity

| Change                        | Effect on monthly cost         |
| ----------------------------- | ------------------------------ |
| Cloud SQL HA                  | +$300                          |
| Second region                 | +$500–1,500                    |
| Every dedicated tenant min 1  | +$50 per tenant                |
| Gemini volume ×10             | +$270 at Flash standard        |
| Cloud Armor Enterprise        | +$200 paygo, +$3,000 annual    |
| CUD at 1 year on the baseline | −20–30% on compute             |
| Preview TTL halved            | −50% on preview DB and storage |

## 13. Caveats

- Cloud Run, Cloud SQL, Gemini, and Cloud Armor figures come from official pricing pages on
  2026-12-15. Memorystore, load balancing, Cloud NAT, GCS, Artifact Registry, and Logging are
  list-price assumptions that must be re-checked.
- Regional prices differ. `europe-west1` is in Cloud Run Tier 1 per the pricing page.
- Egress and AI usage are the two variables most likely to exceed the model.
- Gross margin excludes payment processing (~3%), support staff, and sales.
