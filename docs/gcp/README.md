# Kwiva Cloud on Google Cloud

**Status:** plan (proposed replacement)
**Date:** 2026-12-15
**Audience:** framework and platform maintainers
**Scope:** the v1 deployment platform for Kwiva Cloud, its AI layer, its pricing plans, and its cost model, implemented entirely on Google Cloud.

This docset proposes Google Cloud as the single substrate for Kwiva Cloud v1. It replaces the
three-provider composition recorded in `docs/features/cloud-platform-integrations.md` and the
hosting decisions in `docs/plans/cloud-ai-builder.md` (Railway host, Neon data plane, Cloudflare
as the required edge). Until the ADRs listed in `migration.md` are accepted, those documents
remain the recorded plan; this docset is the proposed successor.

## 1. Decisions at a glance

| #   | Decision                                                                                                | Rationale                                                                                             | Detail                  |
| --- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------- |
| D1  | Google Cloud is the v1 substrate for the control plane and runtime                                      | One provider, one IAM, one bill, one credit pool                                                      | `architecture.md`       |
| D2  | Cloud Armor is the required edge; Cloudflare is optional and customer-connected                         | Removes a mandatory third party while keeping a BYO-edge path                                         | `architecture.md` §6    |
| D3  | Cloud SQL for PostgreSQL is the data plane; previews get their own database                             | Cloud SQL is the managed Postgres in GCP; branching is replaced by database-per-preview plus a reaper | `architecture.md` §7    |
| D4  | Cloud Run services, worker pools, and jobs; GKE Autopilot + Sandbox for untrusted AI code               | Long-lived control plane and router, scale-to-zero previews, isolated builder execution               | `architecture.md` §8    |
| D5  | Vertex AI Gemini is the default AI platform; `@kwivajs/ai/providers` is the only LLM seam               | Keeps model access out of framework runtime and MCP                                                   | `ai-platform.md`        |
| D6  | Global external Application Load Balancer + Certificate Manager + Cloud DNS + Cloud CDN + IAP           | The GCP edge stack that replaces the Cloudflare slice                                                 | `deployment-runbook.md` |
| D7  | Single region by default, a multi-region profile for Enterprise                                         | Most customers do not need active-passive in year one                                                 | `architecture.md` §11   |
| D8  | Free / Pro / Team / Agency / Enterprise plans with per-project, per-seat, per-region, and usage pricing | One model that serves indie, team, agency, and enterprise segments                                    | `pricing-plans.md`      |
| D9  | BigQuery is the metering and cost-allocation source of truth                                            | Billing export plus product usage events                                                              | `cost-analysis.md` §3   |
| D10 | Use the Google for Startups Cloud credits to fund the first year                                        | Scale AI tier is the largest single pool available                                                    | `cost-analysis.md` §8   |

## 2. Document index

| File                     | What it covers                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------ |
| `README.md`              | Scope, decisions, index, conventions                                                             |
| `architecture.md`        | Logical and physical architecture, service map, request flows, tenancy, data, edge, multi-region |
| `deployment-runbook.md`  | Phase-by-phase provisioning and deployment with commands and verification                        |
| `ai-platform.md`         | Kwiva Cloud AI and `@kwivajs/ai` on Vertex AI: packages, models, safety, evaluation, metering    |
| `pricing-plans.md`       | Plans, features, per-* pricing, add-ons, overages, segments                                      |
| `cost-analysis.md`       | Unit prices, assumptions, baseline and scale scenarios, margins, credit strategy                 |
| `operations-security.md` | SLOs, observability, IAM, secrets, backups, DR, incident runbooks                                |
| `migration.md`           | What changes from the three-provider plan, ADR backlog, phased migration, rollback, risks        |

Reading order: `README` → `architecture` → `deployment-runbook` → `ai-platform` →
`pricing-plans` → `cost-analysis` → `operations-security` → `migration`.

## 3. Conventions

- `REGION` is a placeholder for the primary region. Examples in this docset use
  `europe-west1` (Belgium) as primary and `us-central1` (Iowa) as secondary.
- Prices are list prices in USD, `us-central1` unless stated, captured on 2026-12-15 from
  Google Cloud pricing pages. Always re-check before committing.
- `PROJECT` is a placeholder for the Google Cloud project ID.
- Hostnames use the product domain `k.app`: `<slug>.k.app`, `<slug>-<env>.k.app`,
  `<slug>-pr-<n>.k.app`. Custom domains are optional.
- "Tenant" means one Kwiva organization. "Project" means a Kwiva Cloud project, not a Google
  Cloud project. Where ambiguous, this docset writes "GCP project".
- The word "branch" is avoided for databases; this docset uses "preview database".

## 4. Hard rules carried over

- App code imports only `@kwivajs/*`. Google Cloud SDKs are imported only inside the
  `@kwivajs/*` packages that wrap them (`@kwivajs/gcp`, `@kwivajs/ai/providers`).
- Every app-facing construct is a `defineX` factory with a `make:` generator.
- The `@kwivajs/*` dependency graph stays acyclic.
- The model IR remains frozen and additive-only.
- Kwiva remains the identity authority for app users. IAP and Cloud Armor protect entry
  points; they never grant application roles.
- No LLM call in framework runtime or MCP. Model calls live in the Cloud builder service
  behind `@kwivajs/ai/providers`.

## 5. What this docset does not cover

- Kwiva framework internals unrelated to Cloud.
- The AI patch format and recipe contract, which remain in `docs/features/ai-builder.md`.
- Customer application code and its own provider choices.
- Legal terms, tax, or reseller agreements. `pricing-plans.md` covers packaging only.

## 6. Open ADRs

The replacement needs the following accepted ADRs before implementation:

1. GCP as the v1 Cloud substrate.
2. Cloud Armor as the required edge; customer-connected Cloudflare as an optional mode.
3. Cloud SQL and database-per-preview replacing Neon branches.
4. `@kwivajs/gcp` package and the engine-seal amendment for Google Cloud SDKs.
5. `@kwivajs/ai` on Vertex AI.
6. Multi-region and data-residency profile.

See `migration.md` §3 for the proposed ADR text and the mapping from the old decisions.
