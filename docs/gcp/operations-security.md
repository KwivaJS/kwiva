# Operations and Security

**Status:** plan
**Parent:** `README.md`
**Scope:** SLOs, observability, IAM, secrets, network security, backup/DR, incident response, and operational runbooks for Kwiva Cloud on GCP.

## 1. Service level objectives

| Service             | SLI                                                           | Target | Error budget (30 days) |
| ------------------- | ------------------------------------------------------------- | ------ | ---------------------- |
| Control plane API   | Successful requests / total (5xx excluded)                    | 99.9%  | 43 min                 |
| Hostname router     | Successful requests / total                                   | 99.95% | 21 min                 |
| Tenant runtime      | Successful requests / total per environment                   | 99.9%  | 43 min                 |
| Deployment pipeline | Deployments reaching `active` / attempted                     | 99%    | 1 in 100               |
| AI builder          | Successful generations / total, excluding validation failures | 99%    | 1 in 100               |
| Console             | Successful page loads                                         | 99.5%  | 3.6 h                  |

- Each SLO has a dashboard, an alert burn-rate policy, and an owner.
- Error budget exhaustion freezes feature releases for that service until the budget recovers or an exception is approved.
- Tenant runtime SLO is reported per environment and aggregated per organization.

## 2. Observability

| Signal                  | Destination                   | Retention                |
| ----------------------- | ----------------------------- | ------------------------ |
| Platform audit logs     | Cloud Logging → BigQuery sink | 400 days                 |
| Application logs        | Cloud Logging → GCS sink      | 30 days hot, 1 year cold |
| Access logs (LB, Armor) | Cloud Logging                 | 30 days                  |
| Metrics                 | Cloud Monitoring              | 24 months                |
| Traces                  | Cloud Trace                   | 30 days                  |
| Errors                  | Error Reporting               | 30 days                  |
| Profiles                | Cloud Profiler                | 30 days                  |
| Deployment records      | Cloud SQL + BigQuery          | Forever                  |

Golden dashboards:

1. Platform: request rate, 5xx, p50/p95/p99, Cloud Run instances, CPU and memory, cold starts.
2. Data: Cloud SQL CPU, memory, connections, disk, replication lag, slow queries.
3. Edge: requests, cache hit ratio, WAF denies by rule, rate-limit bans, bot score.
4. Delivery: deployments by status, duration, rollback count, build failures.
5. AI: requests, tokens, cost, p95 latency, 429 rate, eval score.
6. Business: active orgs, projects, environments, previews, AI credits consumed.

Alert policy:

| Condition                           | Severity | Route  |
| ----------------------------------- | -------- | ------ |
| 5xx > 1% for 5 min                  | P1       | Page   |
| Router p95 > 500 ms for 10 min      | P1       | Page   |
| Cloud SQL connections > 80%         | P2       | Ticket |
| Cloud SQL replication lag > 60 s    | P1       | Page   |
| WAF deny rate > 5% for 10 min       | P2       | Ticket |
| Certificate expiry < 30 days        | P2       | Ticket |
| Budget > 90%                        | P2       | Ticket |
| AI error rate > 5%                  | P3       | Ticket |
| Deployment failure streak ≥ 3       | P2       | Ticket |
| Preview database count > 90% of cap | P3       | Ticket |

## 3. IAM model

```text
Organization
  ├─ group: kwiva-cloud-admins      roles/owner (break-glass only)
  ├─ group: kwiva-cloud-platform    roles/editor on Cloud projects, no billing
  ├─ group: kwiva-cloud-ops         roles/viewer + run.admin + monitoring.editor
  ├─ group: kwiva-cloud-billing     roles/billing.admin
  ├─ group: kwiva-cloud-security    roles/securityreviewer + iap.admin
  └─ group: kwiva-cloud-support     roles/run.viewer + logging.viewer

Workload identities
  ├─ cloud-api      cloudsql.client, secretmanager.secretAccessor (scoped)
  ├─ cloud-router   run.invoker on tenant services
  ├─ cloud-worker   cloudsql.client, pubsub.subscriber, tasks.consumer
  ├─ ai-builder     aiplatform.user, secretmanager.secretAccessor (AI secrets)
  └─ deployer       run.admin, clouddeploy.operator, artifactregistry.writer
```

Rules:

- Humans get access through groups, never individual grants.
- Service accounts have one job each and no `roles/editor`.
- No service-account keys. Workload Identity Federation for GitHub.
- Secret access is scoped with IAM conditions to the owning service account.
- Production access is just-in-time through an approved elevation group, with an audit trail.
- Quarterly access review; stale grants removed.

## 4. Secrets and keys

- Secret Manager stores every credential: DB URLs, API keys, BYO model keys, webhook secrets, signing keys.
- Naming: `kwiva/<env>/<purpose>/<name>`, for example `kwiva/prod/db/tenant-url`.
- One secret per environment and tenant namespace. A preview cannot read production secrets.
- Rotation: 90 days for provider keys, 180 days for internal credentials, immediate on incident.
- CMEK through Cloud KMS for Cloud SQL, GCS, BigQuery, and Secret Manager in Enterprise.
- Key rings and keys are per region; multi-region uses replicated secrets.
- Never log a secret. Log access metadata only.
- Secret versions are disabled, not deleted, during rotation; destroy after the retention window.

## 5. Network security

- Default deny ingress. Only the load balancer, health checks, and Private Service Connect are allowed.
- Cloud Run ingress `internal-and-cloud-load-balancing` for every service behind the LB.
- Private Google Access for Vertex AI, GCS, and BigQuery.
- VPC Service Controls perimeter around tenant data, Vertex AI, BigQuery, and GCS for Enterprise.
- Cloud NAT for controlled egress; no external IPs on workloads.
- Firewall rules are reviewed as code in Terraform.
- Admin access through IAP, not a public bastion.
- Optional customer Cloudflare mode: allowlist Cloudflare IP ranges at the LB, keep Armor behind it, and verify the original client IP chain.

## 6. WAF lifecycle

```text
propose rule → log-only (1 week) → review matches → enforce → monitor → retire
```

- Rules live in Terraform, reviewed like code.
- Every rule has an owner, a priority, a reason, and an expiry review.
- False-positive response: switch to preview mode, analyze `enforcedSecurityPolicy`, add an exception by path/host, re-enforce.
- Rate limits use the real client IP. The trusted proxy chain must be correct before enabling them.
- WAF is never the only authorization check. Kwiva auth decides identity and permissions.
- Bot management and reCAPTCHA are enabled per organization where needed.

## 7. Backup and disaster recovery

| Asset                      | Mechanism                       | RPO      | RTO     |
| -------------------------- | ------------------------------- | -------- | ------- |
| Cloud SQL control          | Automated backups + PITR        | 5 min    | 1 hour  |
| Cloud SQL tenant           | Automated backups + PITR        | 5 min    | 2 hours |
| GCS artifacts              | Object versioning + dual-region | ~0       | Minutes |
| Secrets                    | Secret Manager replication      | ~0       | Minutes |
| BigQuery                   | Time travel + snapshots         | 1 hour   | 4 hours |
| Terraform state            | Versioned GCS bucket            | ~0       | Minutes |
| Region loss (multi-region) | Read replica promotion          | ≤ 15 min | 4 hours |

- Restore is tested quarterly into a scratch project.
- A backup that has never been restored is not a backup.
- Document the data-loss statement for every restore: PITR restores to a point, not to the last write.

## 8. Incident management

Severities:

| Severity | Definition                                             | Response                                |
| -------- | ------------------------------------------------------ | --------------------------------------- |
| P1       | Customer traffic down, data loss risk, security breach | Page immediately, incident commander    |
| P2       | Major feature degraded, deployment pipeline blocked    | Page in business hours, 1-hour response |
| P3       | Minor degradation, single tenant                       | Ticket, next business day               |
| P4       | Cosmetic or question                                   | Ticket                                  |

Roles: incident commander, communications lead, operations lead, scribe.

Process:

1. Detect and declare. Open an incident channel.
2. Stabilize: roll back, shift traffic, or disable the failing feature.
3. Communicate: status page for P1/P2, customer notice for affected tenants.
4. Diagnose with traces, logs, and the deployment ID.
5. Resolve and verify with smoke tests.
6. Blameless postmortem within 5 business days for P1/P2, with action items and owners.

## 9. Change management

- Terraform for infrastructure; plan reviewed and applied through CI.
- Cloud Deploy for application releases; production requires approval.
- Migrations reviewed by a second engineer; expand/contract; forward-only.
- WAF and IAM changes are code changes, not console edits.
- Emergency changes are allowed but must be backfilled into Terraform within 24 hours.
- Every deployment carries a Kwiva deployment ID and a changelog entry.

## 10. Compliance

- SOC 2 Type II readiness from year one: access reviews, change management, incident records, vendor review.
- GDPR: data processing agreement, region pinning, deletion/export tooling, subprocessor list.
- HIPAA: BAA add-on on Enterprise, with a constrained configuration and no PHI in prompts.
- Data retention: tenant data deleted on request; backups expire on the documented schedule.
- Cloud provider terms and the shared responsibility model are documented for customers.

## 11. Operational runbooks

### 11.1 Preview database leak (count above cap)

```text
1. Alert: previews_live > 0.9 × cap.
2. Query the control plane for previews past TTL.
3. Run `gcloud run jobs execute preview-reaper --wait`.
4. If still above cap, pause new preview creation (feature flag).
5. Investigate why the reaper failed: Cloud Scheduler, permissions, long-running job.
6. Raise the cap only after the cause is fixed.
```

### 11.2 Cloud SQL primary failover

```text
1. Confirm: Cloud SQL dashboard shows the primary down, writes failing.
2. HA instance: wait for automatic failover (typically minutes), then verify.
3. Non-HA or region loss: promote the read replica.
4. Update the connection secret to the new primary.
5. Redeploy or restart services that cache connections.
6. Verify /health/ready and a write test.
7. Record RPO/RTO and open a postmortem.
```

### 11.3 Certificate renewal failure

```text
1. Certificate Manager shows PROVISIONING or FAILED.
2. Verify the DNS authorization CNAME exists and is public.
3. Re-check the wildcard entry and the map.
4. If the cert is near expiry, attach a temporary certificate or serve the previous map.
5. Fix DNS, wait for issuance, verify with `openssl s_client`.
```

### 11.4 WAF false positive

```text
1. Customer reports a blocked request; capture the request ID.
2. Find the log entry and the enforced security policy rule priority.
3. Reproduce with the same payload in staging.
4. Set the rule to preview or add a precise exception (host + path + signature).
5. Re-test legitimate traffic and the attack payload.
6. Record the change and review in one week.
```

### 11.5 Vertex AI outage or quota exhaustion

```text
1. Alert: AI error rate > 5% or 429 ratio > 10%.
2. Check the Google Cloud status dashboard.
3. Retry with backoff; fall back to the cheaper model if the recipe allows.
4. Raise the quota if the limit is the cause.
5. If the outage is regional, route to the global endpoint (multi-region) or queue.
6. Keep previews and deployments running; AI is not on the serving path.
```

### 11.6 Secret rotation

```text
1. Create the new secret version.
2. Deploy a new revision that reads `latest`.
3. Verify the service works.
4. Disable the old version after the soak period.
5. Destroy after 30 days.
6. If something fails, re-enable the old version and roll back.
```

### 11.7 Region failover (multi-region)

```text
1. Declare P1. Confirm the primary region is unhealthy, not just one service.
2. Shift LB traffic to the secondary backend (or rely on health-check failover).
3. Stop writes to the old primary.
4. Promote the Cloud SQL replica.
5. Update the connection secret and restart services.
6. Verify reads and writes, then resume.
7. Rebuild the old region as a replica before returning.
```

## 12. Access review checklist

- [ ] No service-account keys exist.
- [ ] Every human grant is through a group.
- [ ] Dormant accounts removed quarterly.
- [ ] Break-glass access used and logged.
- [ ] Secret access scoped and reviewed.
- [ ] Terraform is the source of truth for IAM.
