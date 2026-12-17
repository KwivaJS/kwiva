# Pricing Plans and Packaging

**Status:** proposal
**Parent:** `README.md`
**Scope:** Kwiva Cloud plans for every customer segment, with per-* pricing units.

All amounts are USD, monthly unless stated. They are proposals, not published prices.
Cost inputs are in `cost-analysis.md`.

## 1. Segments

| Segment             | Who                                | Primary need                                           | Best plan           |
| ------------------- | ---------------------------------- | ------------------------------------------------------ | ------------------- |
| Indie / hobby       | Solo developer, side project       | Cheap, no surprise bill                                | Free → Pro          |
| Startup team        | Seed–Series A product team         | Previews, custom domains, SSO                          | Team                |
| Agency / freelancer | Builds for many clients            | Many projects, client separation, consolidated billing | Agency              |
| Enterprise          | Regulated or large org             | Private deployment, regions, SLA, compliance           | Enterprise          |
| Platform partner    | Reseller, marketplace, white-label | Client sub-orgs, markup                                | Agency → Enterprise |

## 2. Packaging principles

1. Charge for the things that scale: projects, environments, previews, regions, AI tokens.
2. Keep the entry tier genuinely usable so developers learn the model.
3. Do not sell a plan that loses money on its included usage. Every included unit has a
   cost ceiling in `cost-analysis.md`.
4. One base metric per segment: project for Pro, organization for Team/Agency, region +
   commitment for Enterprise.
5. Never meter surprises. Show a live estimate and allow hard spend caps.
6. Credits are a discount on infrastructure, not a price subsidy forever.

## 3. Plans

|                          | **Free**              | **Pro**                      | **Team**                        | **Agency**                        | **Enterprise**              |
| ------------------------ | --------------------- | ---------------------------- | ------------------------------- | --------------------------------- | --------------------------- |
| Price                    | $0                    | **$29/mo per project**       | **$149/mo per org**             | **$349/mo per org**               | **From $2,000/mo annual**   |
| Included projects        | 1                     | 1 (each extra $19)           | 10 (extra $12)                  | 50 (extra $8)                     | Unlimited, fair use         |
| Seats                    | 1                     | 3 (extra $10)                | 10 (extra $20)                  | 25 (extra $20)                    | Custom                      |
| Environments per project | 1 prod + 1 staging    | 1 prod + 1 staging + 5 named | 1 prod + 3 staging + 10 named   | 1 prod + 3 staging + 20 named     | Unlimited                   |
| Preview environments     | 2                     | 10                           | 50                              | 200                               | Unlimited, fair use         |
| Runtime                  | Pooled, scale-to-zero | Pooled, min 0                | Dedicated, min 0                | Dedicated, min 0                  | Dedicated, min 1            |
| Database                 | 0.5 GB                | 5 GB                         | 50 GB                           | 200 GB                            | Custom                      |
| Object storage           | 1 GB                  | 25 GB                        | 250 GB                          | 1 TB                              | Custom                      |
| Custom domains           | None (`*.k.app`)      | 1                            | 10                              | 50 + white-label                  | Unlimited                   |
| Edge / WAF               | Managed WAF, shared   | Managed + 5 custom rules     | Managed + 25 rules, rate limits | Managed + 100 rules, bot controls | Custom policy, dedicated IP |
| Preview protection       | Kwiva auth            | IAP                          | IAP + SSO                       | IAP + SSO                         | IAP + SSO/SCIM              |
| SSO                      | No                    | No                           | Google/Microsoft/Okta           | Google/Microsoft/Okta             | SAML/SCIM                   |
| Log retention            | 3 days                | 14 days                      | 30 days                         | 30 days                           | Custom                      |
| AI credits               | 20                    | 200                          | 1,000                           | 3,000                             | Custom                      |
| Support                  | Community             | Email                        | Priority                        | Priority                          | 24/7 + TAM                  |
| SLA                      | None                  | None                         | 99.9% target                    | 99.9% target                      | 99.9% contractual           |
| Regions                  | 1                     | 1                            | 1                               | 1                                 | 1+                          |
| Client sub-orgs          | No                    | No                           | No                              | 5 (extra $29)                     | Unlimited                   |

## 4. Per-* pricing units

Every unit below is either included in a plan or sold as an add-on or overage.

| Unit                      | Price             | Notes                                |
| ------------------------- | ----------------- | ------------------------------------ |
| Per project               | $8–19/mo by plan  | Cheapest on Agency, dearest on Pro   |
| Per seat                  | $10–20/mo by plan | Owners, developers, viewers included |
| Per named environment     | $5/mo             | Beyond the included count            |
| Per preview pack (10)     | $5/mo             | Expire with the preview TTL          |
| Per region                | $99/mo            | Team/Agency; Enterprise custom       |
| Per AI credit (1k tokens) | $0.01             | Packs: 1,000 for $10                 |
| Per GB database storage   | $0.25/mo          | Above included                       |
| Per GB object storage     | $0.03/mo          | Above included                       |
| Per GB egress             | $0.12             | Above included                       |
| Per 1M edge requests      | $0.50             | Above included                       |
| Per build minute          | $0.01             | Above included                       |
| Per DB compute hour       | $0.08             | Above included                       |
| Per dedicated IP          | $20/mo            | Enterprise/Team add-on               |
| Per GB log retention      | $0.10/mo          | Above plan retention                 |
| Per client sub-org        | $29/mo            | Agency                               |
| Per BAA                   | $500/mo           | Enterprise                           |
| Per private deployment    | Custom            | Enterprise                           |

Included usage per plan (monthly):

|                    | Free | Pro   | Team   | Agency | Enterprise |
| ------------------ | ---- | ----- | ------ | ------ | ---------- |
| Runtime vCPU-hours | 10   | 100   | 500    | 1,500  | Custom     |
| Edge requests      | 1M   | 10M   | 100M   | 500M   | Custom     |
| Egress             | 5 GB | 50 GB | 500 GB | 2 TB   | Custom     |
| Build minutes      | 30   | 300   | 2,000  | 10,000 | Custom     |
| DB compute hours   | 20   | 200   | 1,000  | 4,000  | Custom     |

## 5. Add-ons

| Add-on                             | Price          | Available on                    |
| ---------------------------------- | -------------- | ------------------------------- |
| AI credit pack (1,000)             | $10            | Pro and above                   |
| Preview pack (10)                  | $5/mo          | Pro and above                   |
| Extra region                       | $99/mo         | Team, Agency; Enterprise custom |
| Dedicated IP                       | $20/mo         | Team and above                  |
| Extended logs (100 GB)             | $10/mo         | Pro and above                   |
| HIPAA BAA                          | $500/mo        | Enterprise                      |
| Private deployment (single tenant) | From $1,500/mo | Enterprise                      |
| White-label domain                 | $49/mo         | Agency, Enterprise              |
| Priority support                   | $99/mo         | Pro                             |

## 6. Commitments and discounts

- **Annual:** 2 months free (16.7%).
- **Enterprise:** annual contract, committed spend, volume tiers at $50k, $150k, $500k.
- **Startups:** 50% off the first 6 months for companies in an accredited accelerator, on
  proof.
- **Education and nonprofits:** 50% off Team and Agency.
- **Agency volume:** 10% off at 10 client sub-orgs, 20% at 25.
- **Credits:** Google for Startups credits fund the infrastructure, not customer discounts.
  Do not price below cost to burn credits.

## 7. Overage behavior

- Soft cap at 80% of included usage: email and in-app notice.
- Hard cap at 100% by default: new deployments pause, running apps keep serving.
- The billing owner can raise the cap or buy an add-on.
- No silent overage charges. The estimate is visible before deploy.

## 8. Examples

| Customer     | Configuration                                                         | Monthly                                                 |
| ------------ | --------------------------------------------------------------------- | ------------------------------------------------------- |
| Indie        | Pro, 1 project, 2 previews, 5 GB storage, 150 AI credits              | $29 + $0 + $0 = **$29**                                 |
| Small team   | Team, 6 projects, 8 seats, 20 previews, 30 GB storage, 800 AI credits | **$149**                                                |
| Agency       | Agency, 40 projects, 5 client sub-orgs, 150 previews                  | $349 + $0 (5 included) = **$349**                       |
| Scaling team | Team + 2 extra projects + 10 extra previews + 1 region                | $149 + $24 + $5 + $99 = **$277**                        |
| Enterprise   | Annual, 2 regions, BAA, private deployment, 5k AI credits             | From $2,000 + $99 + $500 + $1,500 + usage = **$4,099+** |

## 9. What each plan is buying

- **Free:** evaluation of the workflow; no custom domain; pooled capacity.
- **Pro:** a real side project or prototype in production; custom domain; predictable base.
- **Team:** a startup product; SSO; dedicated runtime; more previews.
- **Agency:** many client projects with separation and consolidated billing.
- **Enterprise:** isolation, regions, compliance, SLA, and a named contact.

## 10. Pricing FAQ

**Why per project on Pro?**
It tracks the resource boundary and is easy to understand. Team and Agency move to an
org base because those buyers run many projects.

**Why is AI metered?**
Model tokens are variable cost. Included credits make the plan predictable; packs cover
heavy use.

**Can a customer bring their own model key?**
Yes on Team and above. They still pay for the platform; token cost moves to them.

**Can a customer connect their own Cloudflare?**
Yes. It is an optional edge mode on Team and above, and Kwiva's Cloud Armor policy stays
behind it. It does not reduce the price, because origin protection and WAF policy still run.

**What happens when credits run out?**
Hard cap: generation pauses, apps keep serving. The customer can buy a pack or wait for the
monthly reset.

**Do previews count as projects?**
No. They are metered as previews and capped by plan.

## 11. Open questions

1. Is Pro $29 per project too high for the indie segment? Test $19 and $29.
2. Should Free include a custom domain? Current proposal: no.
3. Should AI be included on Free at all? Current proposal: 20 credits for activation.
4. Is the Enterprise floor $2,000 or $1,500? Depends on private-deployment cost.
5. Do agencies need per-client SSO and client billing in v1, or later?
