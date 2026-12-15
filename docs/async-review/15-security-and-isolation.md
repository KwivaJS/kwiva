# 15 — Security and Isolation

Status: Phase 15 output. Threat-oriented review of the three subsystems.

## 1. Tenant isolation

Verified: **no tenant identifier exists** in any event, job, outbox, failed-job, batch or workflow run/step record. Tenant context lives in the HTTP/auth layer (`currentAuth`, `currentContext`) and stops at the request boundary.

| Surface | Isolation |
| --- | --- |
| Event publication/subscription | None (process-wide registries) |
| Job queue records | None (`QueuedJobRecord` has no tenant) |
| Outbox rows | None |
| Failed-job registry | None |
| Batch records | None |
| Workflow runs/steps | None (engine `context` is pass-through, not enforced) |
| Worker tenant context | None |
| Per-tenant concurrency/rate limits | None |

**Scenario (HIGH):** two tenants share one worker process and one pg-boss database. An operator API (or any code path) that cancels/retries/inspects by id (`retryFailed(id)`, `cancelWorkflowRun(id)`, `queue:retry`) has no tenant check. Within the process, tenant A's code can read tenant B's failed inputs through `failedJobs()`.

Tenant fields must be captured at publication/claim time and enforced at every read/write, not merely logged.

## 2. Actor context

No actor identity or type is recorded for events, jobs or workflow runs. Background execution is anonymous. Consequences: no audit trail of who initiated a job or workflow, no distinction between user, service and system actors, and no authorization decision possible at execution time. An HTTP user is not available later; the actor must be captured as data at dispatch time and re-authorized when used.

## 3. Payload and execution security

| Concern | Finding |
| --- | --- |
| Payload validation | Standard Schema is optional; durable jobs without a schema execute arbitrary persisted input |
| Serialization | JSON only; no unsafe deserializers or `eval` found |
| Encryption at rest | Jobs only, opt-in (`encrypted` + `JobCipher`, AES-256-GCM). Workflow input/output and pg-boss envelopes are plaintext unless the app encrypts them |
| Secret exposure | `FailedJob.input` retains payloads in memory; no redaction or retention policy |
| Prototype pollution | No merge of untrusted payloads into framework context was found; context overrides are internal. Handler code may still merge untrusted input |
| Arbitrary code execution | The pg-boss envelope's `jobKey` must resolve to a code-registered definition; unknown keys throw (`mirror.ts:161-178`). No dynamic code loading from payloads |
| Queue poisoning | No envelope signature or MAC. Anyone with database or process access can enqueue a valid `jobKey` with crafted input |
| Validation ordering | Bus **pattern listeners run before** the event's own schema validation (`define-event-bus.ts:265-271`) |
| Event spoofing | Any code can emit any catalog name; a different event registered under an existing name silently replaces it (`define-event-bus.ts:181-188`) |
| External callback authentication | No webhook signature verification for workflow signals; the app must authenticate its endpoint |
| Replay attacks | No event IDs, inbox or dedupe, so a captured signal/event can be replayed |

## 4. Operational security

- Worker and CLI processes run with full application and database permissions. There is no separation between enqueue, consume and administer.
- Inspection, retry and cancellation (`queue:retry`, `queue:failed`, `cancelWorkflowRun`, `rerunWorkflowRun`) have no permission checks at the framework layer.
- Failed-job and batch state is process-local, so operators can only act on the process that holds it.
- No audit log exists for administrative actions.
- Logging: the frameworks log queue/attempt/error message, not payloads (verified in the paths read). The workflow engine's own logs were not fully audited.

## 5. Findings register

| ID | Severity | Finding | Source | Scenario | Mitigation |
| --- | --- | --- | --- | --- | --- |
| SEC-01 | **CRITICAL** | No tenant context or isolation in events, jobs, outbox or workflows | `job/definition.ts`; `define-event.ts`; `memory-backend.ts` | Cross-tenant retry/inspect/cancel or data read in a shared worker | Envelope tenant field captured at publication; tenant-scoped stores and admin checks; tests for cross-tenant denial |
| SEC-02 | **HIGH** | No actor identity for background execution | same | Cannot audit or authorize who caused a job/workflow | `actor` in envelope/run context; re-authorize on use |
| SEC-03 | **HIGH** | Durable job input is executed without a mandatory schema | `job/validation.ts`; `mirror.ts` | Crafted DB row executes handler with unexpected input | Require Standard Schema for durable queues; validate before lease |
| SEC-04 | **HIGH** | Queue envelopes are unauthenticated (no MAC/signature) | `mirror.ts:104-120` | Queue poisoning by a compromised DB writer | HMAC over envelope with a worker-held key; least-privilege DB roles |
| SEC-05 | **HIGH** | Workflow input/output and signals are plaintext and unauthenticated | `define-workflow.ts`; `runtime.ts:224-234` | Leaked payloads; forged signal wakes a run | Encrypt sensitive fields; authenticate signal senders; signed webhook endpoint |
| SEC-06 | **MEDIUM** | Pattern listeners receive payloads before schema validation | `define-event-bus.ts:265-271` | Invalid/malicious payload reaches wildcard audit or side-effect handlers | Validate the envelope before invoking patterns |
| SEC-07 | **MEDIUM** | Catalog name collision can replace an event | `define-event-bus.ts:181-188` | A module registers a different event under a trusted name | Throw on conflicting registration |
| SEC-08 | **MEDIUM** | Failed inputs are retained in memory indefinitely | `failed/registry.ts` | Secret leakage through introspection/dumps | Redaction, retention, encryption of stored input |
| SEC-09 | **MEDIUM** | No audit trail for retry/cancel/replay | CLI ops; workflows client | Insider action is untraceable | Persist an admin audit log with actor and reason |
| SEC-10 | **MEDIUM** | No replay protection for events/signals | no event id/inbox | Duplicate or forged delivery | Inbox table keyed by event id; signal idempotency keys |
| SEC-11 | **POSITIVE** | No dynamic code execution from payloads; job keys resolve to code-registered definitions | `mirror.ts` | — | Keep this invariant |
| SEC-12 | **POSITIVE** | AES-256-GCM job encryption with versioned envelope is sound when enabled | `queue/crypto.ts`, `aes-gcm.ts` | — | Extend to workflows; key rotation |
