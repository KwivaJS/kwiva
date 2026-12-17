# Deployment Runbook

**Status:** plan
**Parent:** `README.md`
**Scope:** provisioning and deploying Kwiva Cloud on Google Cloud, single region first, then the
multi-region profile.

This runbook is written for a platform engineer with `roles/owner` on a sandbox organization.
Commands use placeholders. Flags on `gcloud` change; run `gcloud <group> <command> --help` before
executing anything you have not run recently.

## 0. Placeholders and prerequisites

```text
ORG_ID            Google Cloud organization id
BILLING_ID        Billing account id
PROJECT           kwiva-cloud-prod
REGION            europe-west1
SECOND_REGION     us-central1
DOMAIN            k.app
GIT_ORG           your-github-org
GIT_REPO          kwiva
```

Prerequisites:

- [ ] Google Cloud organization, billing account, and a domain you can delegate.
- [ ] `gcloud` authenticated; `gcloud auth login` and `gcloud auth application-default login`.
- [ ] Terraform >= 1.9 or OpenTofu, and the Google provider.
- [ ] GitHub repository with Actions enabled.
- [ ] A decision on single region or multi-region for this environment.

Recommended Terraform layout (apply in order):

```text
infra/gcp/
  bootstrap/     projects, folders, APIs, IAM foundations
  network/       VPC, subnets, NAT, DNS zones, Private Service Connect
  data/          Cloud SQL, Memorystore, GCS, KMS, Secret Manager
  runtime/       Cloud Run services, worker pool, jobs, service accounts
  edge/          load balancer, certificates, Cloud Armor, CDN, IAP
  ai/            Vertex AI, Model Armor, DLP, BigQuery datasets
  delivery/      Artifact Registry, Cloud Build, Cloud Deploy, Pub/Sub, Tasks, Workflows
  observability/ log sinks, dashboards, alerts, budgets
```

Keep Terraform state in a versioned GCS bucket with object versioning and a lock file in
Firestore or GCS.

## 1. Phase 0 — Preflight

- [ ] Confirm the GCP organization and billing account.
- [ ] Confirm quotas (Cloud Run services/instances, Cloud SQL, regional IPs, Vertex AI).
- [ ] Decide the primary region and whether this environment is multi-region.
- [ ] Create a shared configuration file with the placeholders above.

Enable the API set once per GCP project:

```bash
gcloud services enable \
  run.googleapis.com sqladmin.googleapis.com redis.googleapis.com \
  storage.googleapis.com secretmanager.googleapis.com cloudkms.googleapis.com \
  artifactregistry.googleapis.com cloudbuild.googleapis.com clouddeploy.googleapis.com \
  compute.googleapis.com certificatemanager.googleapis.com dns.googleapis.com \
  iap.googleapis.com aiplatform.googleapis.com modelarmor.googleapis.com \
  dlp.googleapis.com pubsub.googleapis.com cloudtasks.googleapis.com \
  cloudscheduler.googleapis.com workflows.googleapis.com eventarc.googleapis.com \
  logging.googleapis.com monitoring.googleapis.com bigquery.googleapis.com \
  billingbudgets.googleapis.com
```

**Verify:** `gcloud services list --enabled | wc -l` shows the set.

## 2. Phase 1 — Project factory and organization policy

```bash
gcloud projects create kwiva-cloud-prod --organization=ORG_ID
gcloud billing projects link kwiva-cloud-prod --billing-account=BILLING_ID
gcloud config set project kwiva-cloud-prod
```

Create the folder structure and move the project:

```bash
gcloud resource-manager folders create --display-name=kwiva-cloud --organization=ORG_ID
gcloud projects move kwiva-cloud-prod --folder=FOLDER_ID
```

Organization policies (apply as YAML):

```bash
gcloud org-policies set-policy policy-location.yaml
gcloud org-policies set-policy policy-disable-sa-keys.yaml
```

```yaml
# policy-disable-sa-keys.yaml
constraint: constraints/iam.disableServiceAccountKeyCreation
booleanPolicy:
  enforced: true
```

```yaml
# policy-location.yaml
constraint: constraints/gcp.resourceLocations
listPolicy:
  allowedValues:
    - in:europe-locations
    - in:us-locations
```

- [ ] Enforce uniform bucket-level access.
- [ ] Enforce CMEK on Cloud SQL, GCS, Secret Manager, and BigQuery for Enterprise.
- [ ] Restrict external IPs to load balancers and NAT.

**Verify:** `gcloud resource-manager org-policies list --project=PROJECT`.

## 3. Phase 2 — IAM and service accounts

```bash
gcloud iam service-accounts create cloud-api      --display-name="Kwiva Cloud API"
gcloud iam service-accounts create cloud-router   --display-name="Kwiva hostname router"
gcloud iam service-accounts create cloud-worker   --display-name="Kwiva worker"
gcloud iam service-accounts create ai-builder     --display-name="Kwiva AI builder"
gcloud iam service-accounts create deployer       --display-name="Kwiva deployer"
```

Role bindings, least privilege:

```bash
gcloud projects add-iam-policy-binding PROJECT \
  --member=serviceAccount:cloud-api@PROJECT.iam.gserviceaccount.com \
  --role=roles/cloudsql.client
gcloud projects add-iam-policy-binding PROJECT \
  --member=serviceAccount:ai-builder@PROJECT.iam.gserviceaccount.com \
  --role=roles/aiplatform.user
```

GitHub Workload Identity Federation:

```bash
gcloud iam workload-identity-pools create github --location=global
gcloud iam workload-identity-pools providers create-oidc github-provider \
  --location=global --workload-identity-pool=github \
  --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping=google.subject=assertion.sub,attribute.repository=assertion.repository \
  --attribute-condition="assertion.repository_owner=='GIT_ORG'"
```

- [ ] Bind `deployer` to the GitHub pool for `GIT_ORG/GIT_REPO`.
- [ ] No JSON service-account keys anywhere.
- [ ] Human access through groups, not individual grants.

**Verify:** `gcloud iam service-accounts list`.

## 4. Phase 3 — Network

```bash
gcloud compute networks create kwiva-vpc --subnet-mode=custom

gcloud compute networks subnets create kwiva-run \
  --network=kwiva-vpc --region=REGION --range=10.10.0.0/20 \
  --enable-private-ip-google-access

gcloud compute networks subnets create kwiva-psc \
  --network=kwiva-vpc --region=REGION --range=10.20.0.0/24

gcloud compute addresses create kwiva-nat-ip --region=REGION

gcloud compute routers create kwiva-nat-router \
  --network=kwiva-vpc --region=REGION

gcloud compute routers nats create kwiva-nat \
  --router=kwiva-nat-router --region=REGION \
  --nat-external-ip-pool=kwiva-nat-ip --nat-all-subnet-ip-ranges
```

- [ ] Private Service Connect endpoint for Cloud SQL.
- [ ] Firewall rules: allow health checks from `130.211.0.0/22` and `35.191.0.0/16`;
      deny direct ingress to Cloud Run.
- [ ] Cloud DNS public zone for `DOMAIN`; private zone for `internal.`.
- [ ] Serverless VPC access is not used; Cloud Run uses Direct VPC egress
      (`--network`, `--subnet`, `--vpc-egress`).

**Verify:** `gcloud compute networks subnets describe kwiva-run --region=REGION`.

## 5. Phase 4 — Data plane

### 5.1 KMS

```bash
gcloud kms keyrings create kwiva --location=REGION
gcloud kms keys create cloudsql --keyring=kwiva --location=REGION --purpose=encryption
gcloud kms keys create gcs      --keyring=kwiva --location=REGION --purpose=encryption
gcloud kms keys create secrets  --keyring=kwiva --location=REGION --purpose=encryption
```

### 5.2 Cloud SQL

```bash
gcloud sql instances create kwiva-control \
  --database-version=POSTGRES_16 --edition=ENTERPRISE_PLUS \
  --tier=db-custom-2-8192 --region=REGION \
  --network=kwiva-vpc --enable-private-ip --no-assign-ip \
  --disk-encryption-key=KMS_KEY \
  --backup --enable-point-in-time-recovery

gcloud sql databases create kwiva_cloud --instance=kwiva-control
gcloud sql users set-password postgres --instance=kwiva-control --prompt-for-password
```

- [ ] One control-plane instance; one tenant instance (or dedicated per enterprise).
- [ ] HA (regional) for production; zonal for dev/staging.
- [ ] Read replica in `SECOND_REGION` only for the multi-region profile.
- [ ] Connection limits sized to Cloud Run `max-instances × pool size`.

### 5.3 Memorystore

```bash
gcloud redis instances create kwiva-cache \
  --size=1 --region=REGION --tier=basic --network=kwiva-vpc
```

If your project uses Memorystore for Valkey, use the current `gcloud memorystore` command;
the Redis command above is the equivalent for Memorystore for Redis.

### 5.4 Cloud Storage

```bash
gcloud storage buckets create gs://kwiva-artifacts-ENV \
  --location=REGION --uniform-bucket-level-access \
  --default-encryption-key=GCS_KMS_KEY

gcloud storage buckets create gs://kwiva-assets-ENV \
  --location=REGION --uniform-bucket-level-access

gcloud storage buckets create gs://kwiva-uploads-ENV \
  --location=REGION --uniform-bucket-level-access
```

- [ ] Object versioning on artifacts.
- [ ] Lifecycle: delete preview prefixes after 7 days; nearline after 30 days.
- [ ] CMEK and public access prevention on every bucket.

### 5.5 Secret Manager

```bash
gcloud secrets create kwiva-database-url --replication-policy=user-managed --locations=REGION
gcloud secrets versions add kwiva-database-url --data-file=-
```

- [ ] One secret per environment and purpose; namespaced names
      (`kwiva/prod/db/url`, `kwiva/pr-42/ai/vertex`).
- [ ] IAM condition scoping secrets to the owning service account.
- [ ] Rotation schedule and owners.

**Verify:** run the migrate job (Phase 6) against the control database.

## 6. Phase 5 — Registry and build

```bash
gcloud artifacts repositories create kwiva \
  --repository-format=docker --location=REGION \
  --description="Kwiva Cloud images"

gcloud builds submit --tag REGION-docker.pkg.dev/PROJECT/kwiva/cloud-api:GIT_SHA
```

Cloud Build trigger:

```bash
gcloud builds triggers create github \
  --name=kwiva-main --repo-name=GIT_REPO --repo-owner=GIT_ORG \
  --branch-pattern='^main$' --build-config=cloudbuild.yaml
```

- [ ] `cloudbuild.yaml` builds API, router, worker, console, AI builder, migrate, and sandbox images.
- [ ] Artifact Analysis scans every image.
- [ ] Binary Authorization policy admits only images built by the trusted Cloud Build pipeline.
- [ ] SBOM attached as an attestation.

**Verify:** `gcloud artifacts docker images list REGION-docker.pkg.dev/PROJECT/kwiva`.

## 7. Phase 6 — Compute

```bash
gcloud run deploy cloud-api \
  --image=REGION-docker.pkg.dev/PROJECT/kwiva/cloud-api:GIT_SHA \
  --region=REGION \
  --service-account=cloud-api@PROJECT.iam.gserviceaccount.com \
  --network=kwiva-vpc --subnet=kwiva-run --vpc-egress=private-ranges-only \
  --set-secrets=DATABASE_URL=kwiva-database-url:latest \
  --set-env-vars=NODE_ENV=production,REGION=REGION \
  --cpu=2 --memory=2Gi --min-instances=1 --max-instances=20 \
  --no-allow-unauthenticated --ingress=internal-and-cloud-load-balancing

gcloud run deploy cloud-router \
  --image=REGION-docker.pkg.dev/PROJECT/kwiva/cloud-router:GIT_SHA \
  --region=REGION \
  --service-account=cloud-router@PROJECT.iam.gserviceaccount.com \
  --network=kwiva-vpc --subnet=kwiva-run \
  --min-instances=1 --max-instances=50 \
  --no-allow-unauthenticated --ingress=internal-and-cloud-load-balancing

gcloud run worker-pools create cloud-worker \
  --image=REGION-docker.pkg.dev/PROJECT/kwiva/cloud-worker:GIT_SHA \
  --region=REGION \
  --service-account=cloud-worker@PROJECT.iam.gserviceaccount.com \
  --network=kwiva-vpc --subnet=kwiva-run

gcloud run jobs create cloud-migrate \
  --image=REGION-docker.pkg.dev/PROJECT/kwiva/cloud-migrate:GIT_SHA \
  --region=REGION \
  --service-account=cloud-api@PROJECT.iam.gserviceaccount.com \
  --network=kwiva-vpc --subnet=kwiva-run \
  --set-secrets=DATABASE_URL=kwiva-database-url:latest

gcloud run jobs execute cloud-migrate --region=REGION --wait
```

- [ ] Always-on services use instance-based billing (`--cpu always-allocated` equivalent);
      bursty services use request-based billing.
- [ ] Router is the only public tenant entry, and only through the load balancer.
- [ ] Worker pool runs scheduler, queue consumers, preview reaper, and metering rollup.
- [ ] Each preview is a Cloud Run job that provisions a database and a service, or a slot in
      the pooled runtime.

**Verify:** `gcloud run services describe cloud-api --region=REGION` shows ready;
`gcloud run jobs executions list --job=cloud-migrate --region=REGION` shows success.

## 8. Phase 7 — Edge

### 8.1 Address, NEG, backend

```bash
gcloud compute addresses create kwiva-lb-ip --global --ip-version=IPV4

gcloud compute network-endpoint-groups create kwiva-router-neg \
  --region=REGION --network-endpoint-type=serverless \
  --cloud-run-service=cloud-router

gcloud compute backend-services create kwiva-backend \
  --global --load-balancing-scheme=EXTERNAL_MANAGED

gcloud compute backend-services add-backend kwiva-backend \
  --global --network-endpoint-group=kwiva-router-neg \
  --network-endpoint-group-region=REGION
```

### 8.2 URL map, proxy, forwarding rule

```bash
gcloud compute url-maps create kwiva-urlmap --default-service=kwiva-backend

gcloud compute target-https-proxies create kwiva-https-proxy \
  --url-map=kwiva-urlmap --certificate-map=kwiva-certmap

gcloud compute forwarding-rules create kwiva-https \
  --global --target-https-proxy=kwiva-https-proxy \
  --address=kwiva-lb-ip --ports=443
```

Add an HTTP proxy and forwarding rule on port 80 that redirects to HTTPS.

### 8.3 Certificates

```bash
gcloud certificate-manager dns-authorizations create kwiva-dns-auth --domain=DOMAIN
gcloud certificate-manager dns-authorizations describe kwiva-dns-auth
# add the printed CNAME to Cloud DNS

gcloud certificate-manager certificates create kwiva-wildcard \
  --domains="*.DOMAIN,DOMAIN" --dns-authorizations=kwiva-dns-auth

gcloud certificate-manager maps create kwiva-certmap
gcloud certificate-manager maps entries create kwiva-wildcard-entry \
  --map=kwiva-certmap --certificate=kwiva-wildcard --hostname="*.DOMAIN"
```

### 8.4 DNS

```bash
gcloud dns managed-zones create kwiva-zone --dns-name=DOMAIN --description="Kwiva managed domain"
gcloud dns record-sets create "*.DOMAIN." --zone=kwiva-zone --type=A --ttl=300 --rrdatas=LB_IP
gcloud dns record-sets create "DOMAIN."   --zone=kwiva-zone --type=A --ttl=300 --rrdatas=LB_IP
```

### 8.5 Cloud Armor

```bash
gcloud compute security-policies create kwiva-waf --description="Kwiva baseline WAF"

gcloud compute security-policies rules create 1000 --security-policy=kwiva-waf \
  --expression="evaluatePreconfiguredWaf('sqli-v33-stable')" --action=deny-403
gcloud compute security-policies rules create 1001 --security-policy=kwiva-waf \
  --expression="evaluatePreconfiguredWaf('xss-v33-stable')" --action=deny-403
gcloud compute security-policies rules create 1002 --security-policy=kwiva-waf \
  --expression="evaluatePreconfiguredWaf('lfi-v33-stable')" --action=deny-403
gcloud compute security-policies rules create 1003 --security-policy=kwiva-waf \
  --expression="evaluatePreconfiguredWaf('rce-v33-stable')" --action=deny-403
gcloud compute security-policies rules create 1004 --security-policy=kwiva-waf \
  --expression="evaluatePreconfiguredWaf('scannerdetection-v33-stable')" --action=deny-403

gcloud compute security-policies rules create 2000 --security-policy=kwiva-waf \
  --expression="request.path.matches('/auth/.*') || request.path.matches('/mcp.*')" \
  --action=rate-based-ban \
  --rate-limit-threshold-count=100 --rate-limit-threshold-interval-sec=60 \
  --ban-duration-sec=600 --conform-action=allow --exceed-action=deny-429 \
  --enforce-on-key=IP

gcloud compute backend-services update kwiva-backend \
  --security-policy=kwiva-waf --global
```

- [ ] Every rule starts in preview mode for a week; compare `Cloud Armor` logs before enforcing.
- [ ] Priorities: 1000s WAF, 2000s rate limits, 3000s geo, 9000 default.
- [ ] Attach an org-level hierarchical policy if multiple GCP projects share the edge.
- [ ] Enable Cloud Armor logging (full) on the backend service.

### 8.6 IAP for console, staging, previews

```bash
gcloud iap web enable --resource-type=backend-services --service=kwiva-backend
```

- [ ] Configure the OAuth consent screen and IAP brand.
- [ ] Grant `roles/iap.httpsResourceAccessor` to the internal group.
- [ ] Exempt production hostnames with a URL map rule or a separate backend.

**Verify:** `dig +short '*.DOMAIN'` returns the LB IP; `curl -I https://DOMAIN` returns
`server: Google Frontend`; `curl -I https://preview.DOMAIN` redirects to Google sign-in.

## 9. Phase 8 — AI

```bash
gcloud iam service-accounts create kwiva-ai --display-name="Kwiva AI builder"
gcloud projects add-iam-policy-binding PROJECT \
  --member=serviceAccount:kwiva-ai@PROJECT.iam.gserviceaccount.com \
  --role=roles/aiplatform.user

bq mk --dataset --location=REGION PROJECT:kwiva_metering
bq mk --dataset --location=REGION PROJECT:kwiva_evals
```

- [ ] Vertex AI API enabled; model IDs pinned in `@kwivajs/ai` config.
- [ ] VPC Service Controls perimeter for Vertex AI, GCS, BigQuery if tenant data enters prompts.
- [ ] Model Armor template for prompt injection and harmful content.
- [ ] Sensitive Data Protection inspect/de-identify templates for prompt and log redaction.
- [ ] Quotas per organization: requests per minute and tokens per minute.
- [ ] Token usage events written to `kwiva_metering.ai_usage`.
- [ ] No service-account key is mounted into the AI builder; use the attached service account.

**Verify:** a Cloud Run job calls `generateContent` with a test prompt and writes the token
count to BigQuery.

## 10. Phase 9 — Async, delivery, and scheduling

```bash
gcloud pubsub topics create deployment-requested
gcloud pubsub subscriptions create deployment-worker --topic=deployment-requested
gcloud tasks queues create deployments --location=REGION
gcloud workflows deploy deployment-pipeline --source=deployment.yaml --location=REGION
gcloud deploy apply --file=clouddeploy.yaml --region=REGION
gcloud scheduler jobs create http preview-reaper \
  --schedule="0 * * * *" --uri=https://cloud-api.example/ops/reap \
  --oidc-service-account-email=cloud-worker@PROJECT.iam.gserviceaccount.com
```

- [ ] GitHub webhook → `cloud-webhook` Cloud Run service → Pub/Sub.
- [ ] Cloud Tasks enforces per-deployment idempotency and retry.
- [ ] Workflows orchestrates plan → build → scan → migrate → deploy → verify → promote.
- [ ] Cloud Deploy pipeline `dev → staging → prod` with manual approval before prod.
- [ ] Scheduler jobs: preview reaper, usage rollup, certificate check, backup check.
- [ ] Eventarc triggers for Cloud Build and audit-log events.

**Verify:** push a trivial commit to a test project; watch the workflow reach `active` in
`cloud-api`; confirm the preview hostname serves the app and the production hostname is
unchanged until promotion.

## 11. Phase 10 — Observability and budgets

```bash
gcloud logging sinks create kwiva-audit-bq \
  bigquery.googleapis.com/projects/PROJECT/datasets/kwiva_audit \
  --log-filter="logName:cloudaudit.googleapis.com"

gcloud billing budgets create \
  --billing-account=BILLING_ID --display-name=kwiva-prod \
  --budget-amount=1000USD \
  --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0
```

- [ ] Dashboards: request rate, 5xx, p95 latency, Cloud Run instance count, Cloud SQL
      connections and CPU, WAF denies, AI errors and tokens, deployment success rate.
- [ ] Alerts: 5xx > 1% for 5 min, p95 > 1s, DB connections > 80%, WAF deny spike,
      certificate expiry < 30 days, budget > 90%.
- [ ] Uptime checks for `https://DOMAIN/health/live` and a synthetic preview.
- [ ] Log sinks: audit → BigQuery; app → GCS with retention; errors → Error Reporting.
- [ ] Trace sampling at 10% with 100% on errors.

**Verify:** trigger a deliberate 500 in staging and confirm the alert fires.

## 12. Phase 11 — Multi-region profile

Repeat Phases 3–8 in `SECOND_REGION` with regional backends.

```bash
gcloud compute network-endpoint-groups create kwiva-router-neg-second \
  --region=SECOND_REGION --network-endpoint-type=serverless \
  --cloud-run-service=cloud-router

gcloud compute backend-services add-backend kwiva-backend \
  --global --network-endpoint-group=kwiva-router-neg-second \
  --network-endpoint-group-region=SECOND_REGION
```

- [ ] Cloud SQL cross-region read replica.
- [ ] GCS dual-region bucket for artifacts.
- [ ] Certificate map includes both hostnames.
- [ ] Global LB health checks decide failover.
- [ ] Document the promotion runbook: stop writes, promote replica, update control-plane
      connection, verify, resume.
- [ ] Test a planned failover in staging and record RTO/RPO.

**Verify:** simulate region failure by removing the primary backend; confirm traffic shifts
and the app returns 200 from the secondary.

## 13. Phase 12 — Verification and rollback

### Smoke tests

```bash
curl -sS -o /dev/null -w '%{http_code}\n' https://DOMAIN/health/live
curl -sS -o /dev/null -w '%{http_code}\n' https://DOMAIN/health/ready
curl -sS -o /dev/null -w '%{http_code}\n' https://DOMAIN/
```

- [ ] Create a test project, deploy a preview, promote, roll back.
- [ ] Confirm preview database isolation: a preview cannot read production data.
- [ ] Confirm IAP blocks an unauthenticated preview.
- [ ] Confirm WAF blocks a known XSS probe and allows normal traffic.
- [ ] Confirm `trustProxy` reports the real client IP in rate-limit logs.
- [ ] Confirm a deployment with a bad health check is not activated.

### Rollback

```bash
gcloud run services update-traffic cloud-api \
  --to-revisions=PREVIOUS_REVISION=100 --region=REGION

gcloud deploy rollouts undo ROLLOUT --delivery-pipeline=kwiva-cloud --region=REGION
```

- [ ] Database migrations are forward-only. Restore from PITR only with an explicit
      incident decision and a data-loss statement.
- [ ] Revert Cloud Armor rules by priority; keep the previous policy YAML in Git.
- [ ] Revert certificate/DNS changes only if the new state is broken.

## 14. Quota checklist before launch

| Quota                            | Why                              | Request                  |
| -------------------------------- | -------------------------------- | ------------------------ |
| Cloud Run services per region    | One service per dedicated tenant | Start at 500             |
| Cloud Run instances per region   | Pooled + dedicated               | Start at 200             |
| Cloud SQL instances per region   | Control + tenant + enterprise    | Start at 20              |
| Cloud SQL connections            | Pools per service                | Raise with instance size |
| Regional external IP addresses   | LB + NAT                         | Start at 10              |
| Certificate Manager certificates | Customer domains                 | Start at 100             |
| Vertex AI requests per minute    | AI builder                       | Raise with model         |
| Pub/Sub topics/subscriptions     | Per deployment                   | Usually sufficient       |

## 15. Troubleshooting

| Symptom                          | Likely cause                                    | Fix                                                  |
| -------------------------------- | ----------------------------------------------- | ---------------------------------------------------- |
| 502 from LB                      | Cloud Run ingress restricted, NEG wrong service | Check `--ingress`, NEG service name, health check    |
| 403 on every request             | Cloud Armor default rule or IAP                 | Read `jsonPayload.enforcedSecurityPolicy` in logs    |
| Certificate stuck `PROVISIONING` | DNS auth CNAME missing                          | Re-check Certificate Manager DNS authorization       |
| Cloud Run cannot reach Cloud SQL | No PSC endpoint or wrong VPC                    | Check Direct VPC egress and Cloud SQL private IP     |
| Worker scheduler duplicate runs  | More than one worker instance                   | Leader election or Scheduler job                     |
| AI 429                           | Vertex quota                                    | Raise quota, add backoff, fall back to cheaper model |
| Deploy succeeds but app 500s     | Missing secret version                          | Check Secret Manager IAM and version                 |
