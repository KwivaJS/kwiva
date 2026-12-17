# Cloud Credits and Multi-Project Hosting Plan

**Status:** research plan
**Date:** 2026-12-15
**Scope:** funding the infrastructure and onboarding many projects onto Kwiva Cloud with the
Cloudflare edge-protected topology.

**Goal:** secure non-dilutive startup credits across the cloud providers relevant to Kwiva Cloud,
then use them to host as many projects as possible behind Cloudflare WAF without weakening the
platform's structural limits or security model.

**Non-goals:** provider selection for the Kwiva Cloud implementation itself (that is
`docs/features/cloud-platform-integrations.md`), pricing decisions, and any change to the
topology or edge contracts in `docs/features/kwiva-cloud.md`.

---

## 1. Ground rules

- Credits are promotional, not cash: no equity, non-transferable, usually expire in 12–24 months,
  and cover only eligible services.
- One grant per company per provider is the norm. Some programs disqualify an applicant who
  already redeemed a smaller offer, so the sequence matters.
- Most programs need a live website, an email on that domain, incorporation details, funding
  proof, and a cloud account with a payment method.
- Figures below were published around December 2026. Every number is a ceiling and must be
  re-checked on the provider page before applying.
- Credits stack across providers, not within one provider. Budget the stack, not the headline.

## 2. Credit targets

### 2.1 Hyperscalers

| Provider      | Program                   | Headline value                                            | Gate                                                                                    |
| ------------- | ------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| AWS           | AWS Activate              | $1k–$5k Founders; up to $200k Portfolio; $200k+ AI invite | Pre-Series B, <10 years, paid-tier account; Portfolio needs an Activate Provider Org ID |
| Google Cloud  | Google for Startups Cloud | $2k Start; $200k Scale; $350k Scale AI                    | Start: <2 years + MVP. Scale: pre-seed–Series A, <5 years, ≤$5k prior GCP credits       |
| Microsoft     | Microsoft for Startups    | $200 starter → $5k after verification → up to $150k       | Direct application; Investor Network code unlocks more, faster                          |
| Oracle        | Startup Growth Engine     | $5k–$60k headline; rules allow up to $100k                | Validated product, defined OCI workload, new to OCI, regional rollout                   |
| IBM           | Startup with IBM          | $1k/mo × 12 or $3k/mo × 6; upgrade to $10k/mo             | Application form; Premium upgrade via VC/accelerator                                    |
| Alibaba Cloud | AI Catalyst Program       | Up to $120k + up to 2B Model Studio tokens                | AI-core product, <10 years; applications were temporarily closed in Dec 2026            |
| Huawei Cloud  | Startup Program           | Min $5k, up to $150k (some regional pages advertise more) | <5 years, unlisted, enterprise-verified account                                         |
| Tencent Cloud | Startup Program           | Unpublished discounts/support                             | VC-backed, verified account                                                             |

### 2.2 Edge, security, and data

| Provider          | Program                    | Headline value                                    | Gate                                                                             |
| ----------------- | -------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------- |
| Cloudflare        | Cloudflare for Startups    | $10k bootstrapped; $100k / $350k partner tiers    | <10 years, tech product, live site, public social presence, first-time applicant |
| Akamai            | Akamai Cloud Rise          | $500 → up to $120k in year 1; discounts years 2–3 | <7 years, one traction signal, direct                                            |
| Neon (Databricks) | Databricks Startup Program | $1k self-funded; up to $200k Neon + Databricks    | <$1M, or $1M+/recognized accelerator                                             |
| Supabase          | No standalone program      | $300 via AWS Activate                             | VC-backed, <$5M raised, active AWS account                                       |

### 2.3 PaaS, hosting, and regional clouds

| Provider     | Program                  | Headline value                                             | Gate                                                            |
| ------------ | ------------------------ | ---------------------------------------------------------- | --------------------------------------------------------------- |
| Vercel       | Vercel for Startups      | Up to $30k flex commitment                                 | Approved Vercel partner, Series A or less                       |
| Render       | Render for Startups      | $500 → $100k                                               | New customer, ≤Series A, <$50M raised; higher tiers via partner |
| Fly.io       | Fly.io for Startups      | $1k bootstrapped; $25k venture; $100k top-tier             | Registered business or VC/accelerator backing                   |
| DigitalOcean | DigitalOcean Startups    | Partner-set amount (historically up to $100k; $10k/mo cap) | Applications paused until early 2027                            |
| Vultr        | Digital Start-up Program | Up to $100k + 35% discount                                 | Recent Series A–E, 6 months of cloud invoices, public reference |
| OVHcloud     | Startup Program          | €10k Start; up to €100k Scale (US $12k/$120k)              | Start needs no funding; Scale is Series A+                      |
| Scaleway     | Startup Program          | €1k Founders; €9k Early; €36k Growth                       | <5 years, <50 employees, new customer                           |
| Railway      | Startup Program          | Ended                                                      | No active startup credits                                       |

### 2.4 Recommended sequence for Kwiva Cloud

1. **Cloudflare for Startups** — covers the WAF/edge layer, three enterprise domains, and
   edge services for the first year.
2. **Neon/Databricks** — covers Postgres branches per project and preview.
3. **One hyperscaler** (AWS, GCP, or Azure) for the control-plane and compute account. Apply to
   the one the implementation actually targets; unused credits are not free capacity.
4. **Fly.io or Render** for cheap Bun-host capacity while the control plane matures.
5. **OVHcloud, Scaleway, or Akamai** only when a second region or EU data residency is needed.
6. **Oracle, IBM, Alibaba, Huawei, Tencent** when the product or customer base justifies the
   extra account and region.

## 3. Application process

### 3.1 Credibility kit (build once)

- [ ] Live website with product, team/founder, and contact pages.
- [ ] Business email on the company domain (no Gmail).
- [ ] Incorporation and tax documents.
- [ ] Funding fact sheet: round, date, investors, amount, public links.
- [ ] LinkedIn/X/GitHub presence.
- [ ] Cloud accounts with the business email and a payment method where required.

### 3.2 Per-provider loop

1. Read the eligibility block and the "new customer / prior credits" rules.
2. Pick the tier that matches reality; never inflate funding.
3. Submit the official form with consistent company facts.
4. Record submission date, expected review window, and contact.
5. On approval, record acceptance date, amount, expiry, covered services, and exclusions.
6. Activate only when the workload is ready; many clocks start at acceptance.

### 3.3 Tracking sheet

| Provider   | Tier     | Amount | Accepted | Expires | Covered | Excluded | Account ID |
| ---------- | -------- | ------ | -------- | ------- | ------- | -------- | ---------- |
| Cloudflare | Startups |        |          |         |         |          |            |
| Neon       | Startup  |        |          |         |         |          |            |
| AWS        | Activate |        |          |         |         |          |            |

### 3.4 Sequencing traps

- Google Scale rejects applicants who already hold more than $5k in GCP credits.
- Supabase's AWS Activate offer allows one redemption.
- Cloudflare accepts first-time applicants only.
- DigitalOcean is closed until early 2027; Alibaba was paused in December 2026.
- AWS Founders does not block a later Portfolio upgrade, but Portfolio requires a recent round.

## 4. Kwiva Cloud hosting strategy

### 4.1 Model

```text
Organization (billing + identity)
  └─ Project (deployment boundary, one Git repository)
       └─ Environment (production / staging / pr-<n>)
            └─ Deployment (immutable artifact, promoted not rebuilt)
```

- Hostnames are flat labels: `<slug>.k.app`, `<slug>-<env>.k.app`, `<slug>-pr-<n>.k.app`.
- Each environment selects **Standard** or **Edge-protected** topology, with project and
  registry defaults beneath it.
- Edge-protected puts Cloudflare in front for TLS, WAF, rate limits, Access, and edge cache.
- Each project has one protected production database branch plus one branch per environment
  or preview.

### 4.2 Onboarding phases

**Phase A — organization**

- [ ] Create the organization and define owner/billing roles.
- [ ] Set spend controls and warning thresholds.
- [ ] Choose a plan from the capacity model in §4.4.

**Phase B — Cloudflare zone (once per zone)**

- [ ] Add the zone and set nameservers.
- [ ] Create a proxied wildcard record for the project labels.
- [ ] Set TLS mode to Full (strict); configure the origin certificate.
- [ ] Enable the managed WAF ruleset.
- [ ] Create an Access policy for preview and staging hostnames.
- [ ] Create rate-limit rules for `/auth/*`, `/mcp`, and admin routes.
- [ ] Store the zone ID and API token as Cloud secrets for `@kwivajs/cloudflare`.

**Phase C — project**

- [ ] New project, slug, repository connection with least-privilege token.
- [ ] Project default topology: Edge-protected for public/auth apps, Standard for internal tools.
- [ ] Branch mapping: production, staging, pull requests.
- [ ] Config sections and secret references.
- [ ] Custom domain only where the default `*.k.app` hostname is not enough.

**Phase D — environment policy**

- [ ] Production: Edge-protected, WAF managed + custom rules, origin allowlist.
- [ ] Staging: Edge-protected, Access required, same rate limits.
- [ ] Previews: Edge-protected, Access required, short retention, no production data.

**Phase E — deploy**

- [ ] Push a branch; verify the preview environment and its hostname.
- [ ] Exercise routes, sign-in, MCP, and health endpoints.
- [ ] Promote the artifact to production.
- [ ] Verify rollback before the first customer traffic.

**Phase F — operate**

- [ ] Review usage by project, environment, and capability.
- [ ] Expire previews so hostname, database branch, and storage prefix are released.
- [ ] Prune stale projects and domains.
- [ ] Review audit events and rotate secrets.

### 4.3 WAF policy for a multi-project fleet

- One global managed ruleset per zone; custom rules scoped by hostname and path instead of a
  duplicated ruleset per project.
- Rate limits per environment and route, keyed on the real client IP. Kwiva configures the exact
  trusted-proxy hops; forged forwarded-IP headers are ignored.
- Origin hardening: Cloudflare IP allowlist where the plan permits, otherwise a shared secret
  header verified at origin.
- WAF is never the only authorization check. Edge rules filter traffic; Kwiva auth decides
  identity and permissions.
- Preview protection means Cloudflare Access **and** Kwiva auth.
- Health probes traverse Cloudflare. A green origin behind a broken edge rule is not healthy.
- Cloudflare owns WAF and bot control; the origin owns allowlisting. Do not apply both to the
  same threat class.

### 4.4 Capacity model

```text
database branches = Σ projects × (1 production + named environments + live previews)
hostnames         = Σ projects × (1 production + named environments + live previews)
storage prefixes  = live previews (one per preview)
WAF policy units  = distinct hosts/routes carrying custom rules
```

- Exact allowances are plan-specific and shown in the dashboard.
- Structural limits: one protected production branch per project; quotas per organization and
  project; one runtime per deployment.
- The main multiplier is previews. Keep their retention short.
- Standard topology for internal apps keeps edge capacity for public ones.
- One zone with a wildcard beats one zone per project.
- A monorepo can host many apps under one project boundary; separate repos need separate
  projects.

## 5. Milestones

| Milestone | Outcome               | Exit criteria                                                       |
| --------- | --------------------- | ------------------------------------------------------------------- |
| C0        | Credibility kit ready | Website, domain email, incorporation and funding documents          |
| C1        | First credits secured | Cloudflare + Neon + one compute sponsor accepted                    |
| C2        | One project live      | Edge-protected production with WAF, Access on previews              |
| C3        | Fleet proof           | Two projects, isolated hostnames, shared zone rules                 |
| C4        | Capacity measured     | Monthly edge requests, WAF events, DB branches, storage per project |
| C5        | Scale decision        | Plan quota checked against the target project count                 |

## 6. Risks

| Risk                                       | Mitigation                                                   |
| ------------------------------------------ | ------------------------------------------------------------ |
| Credit expiry before workload is ready     | Track acceptance dates; activate late                        |
| Prior redemption blocks a bigger tier      | Read the prior-credit rules before applying                  |
| WAF rules become unmanageable              | Host/path-scoped custom rules on one managed ruleset         |
| Preview sprawl exhausts branches/hostnames | Short retention, expire previews, prune projects             |
| Origin bypasses the edge                   | Allowlist plus shared secret; health probes through the edge |
| Plan quota hit mid-onboarding              | Capacity model before plan choice; monitor usage             |
| Provider program paused or region-limited  | Apply to more than one provider; re-check quarterly          |

## 7. Open decisions

- [ ] Which hyperscaler is the primary compute account for the first year?
- [ ] How many projects and environments are in scope for the first fleet?
- [ ] Is a second Cloudflare zone needed for production customer domains, or does one
      wildcard zone suffice?
- [ ] Which projects may use Standard topology to save edge capacity?
- [ ] Do we want EU/APAC regions in year one, and does that justify OVHcloud, Scaleway, or
      Akamai applications?

## 8. References

- `docs/features/kwiva-cloud.md` — product surface, topology presets, domains, edge and security.
- `docs/features/cloud-platform-integrations.md` — three-provider composition and Cloudflare
  front request flow.
- `docs/plans/cloud-ai-builder.md` — Edge-protected topology, Cloudflare v1 edge slice, limits.
- `docs/integrations/bun-host.md` — long-lived Bun host as a compute engine under Cloud.
