# 21 — Production Readiness Assessment

Status: Phase 21 output. Scores are 1–5: 1 absent/unsafe, 2 partial, 3 adequate
with caveats, 4 production-usable, 5 robust. Every score cites evidence in this
docset.

## 1. Events

| Dimension | Score | Evidence |
| --- | --- | --- |
| Event contracts | 3 | Strong typed payloads and const identity, but no envelope or serialization contract (doc 03) |
| Versioning | 1 | No version field or registry (doc 03 §4) |
| Metadata | 1 | No event id, tenant, actor, correlation, trace (doc 03 §2) |
| Dispatch | 3 | Works in-process; concurrent `emit`, first-failure-only, no timeout (doc 04) |
| Listeners | 3 | Priority/once/patterns/AppContext; no isolation of all failures, no abort (doc 04) |
| Delivery guarantees | 1 | No persistence, ack, retry, replay (doc 04 §4) |
| Transaction integration | 1 | Events deliver inside transactions; `afterCommit` hook never installed (doc 05 §1) |
| Outbox | 1 | No event outbox; the job outbox is memory-backed and non-serializable (doc 05 §2) |
| Idempotency | 1 | No event ids, inbox or dedupe (doc 05 §3) |
| Observability | 2 | Failure logs only; no delivery state (doc 16) |

**Events readiness: 1.7 / 5.** Suitable for in-process domain notifications in a
single process; not production-ready for integration events or reliable
delivery.

## 2. Jobs

| Dimension | Score | Evidence |
| --- | --- | --- |
| Job definitions | 4 | Typed input, middleware, hooks, unique, backoff, timeout, encryption (doc 06) |
| Dispatch | 3 | Immediate/delayed/priority/afterCommit; no idempotency key, bulk or metadata (doc 06) |
| Queue engine | 2 | Synchronous contract; memory default; mirror over pg-boss (doc 07) |
| Persistence | 2 | Records lack status/history; terminal state in memory (doc 07) |
| Workers | 3 | Clean poll/drain/concurrency; no lease, heartbeat, abort (doc 08) |
| Concurrency | 2 | Worker-local only; no per-queue/tenant/distributed limits (doc 10) |
| Retries | 3 | Correct backoff math; in-process, not persisted, no classification (doc 09) |
| Idempotency | 2 | Dispatch dedupe only; no execution idempotency (doc 09) |
| Scheduling | 2 | Cron evaluation solid; no distributed lock or last-run state (doc 10) |
| Timeouts | 2 | Race-based; handler continues; no signal (doc 09) |
| Failure recovery | 2 | Failed registry in memory; crash recovery not wired (doc 09) |
| Observability | 2 | Live counters and logs; no history or latency (doc 16) |

**Jobs readiness: 2.4 / 5.** The in-process engine is solid for development and
single-process work; the durable multi-worker production path is not yet wired.

## 3. Workflows

| Dimension | Score | Evidence |
| --- | --- | --- |
| Workflow definitions | 3 | Good typed factory; version/concurrency/tenant policy thin (doc 11) |
| Execution model | 4 | Genuine replay state machine owned by OpenWorkflow (doc 11) |
| Steps | 4 | Memoized, persisted, retryable; at-least-once side effects (doc 11) |
| State persistence | 4 | Backend tables; PGLite tested in an example (docs 12, 18) |
| Checkpointing | 4 | Step attempts are checkpoints (doc 12) |
| Durable waits | 4 | Parked sleep and signal-wait state (doc 12) |
| Replay | 4 | Replay with step reuse (doc 12) |
| Recovery | 4 | Lease-based; PGLite restart test exists (doc 12, 18) |
| Cancellation | 3 | Engine supports it; Kwiva tests thin |
| Compensation | 1 | No primitive or helper (doc 12) |
| Observability | 3 | Engine history exists; no Kwiva inspection surface (doc 16) |

**Workflows readiness: 3.5 / 5.** The durable core is production-grade (engine
owned); the Kwiva wrapper lacks tenancy, version policy, event bridging,
compensation and operational tooling.

## 4. Cross-cutting

| Dimension | Score | Evidence |
| --- | --- | --- |
| Package boundaries | 4 | Acyclic, clear ownership, sealed engines (doc 00) |
| Type safety | 4 | Strict TS, generic job/workflow APIs; event metadata untyped because absent |
| Bun-native execution | 3 | Runs under Bun; Node-compat APIs and Node-oriented engine deps (doc 01) |
| Security | 2 | No tenant isolation, unsigned queues, plaintext workflow payloads (doc 15) |
| Multi-tenancy | 1 | No tenant field in any execution record (docs 14, 15) |
| Resource management | 3 | Explicit init/disposal; shutdown lacks deadlines (doc 08) |
| Performance | 3 | In-memory overhead low; backlog scan and poll cadence limit scale (doc 17) |
| Testing | 3 | Broad unit coverage, one strong durable workflow test; no fault injection (doc 18) |
| Application integration | 3 | Explicit boot, HTTP after-response scope; context not propagated (doc 14) |

**Cross-cutting readiness: 2.9 / 5.**

## 5. Overall verdict

| Area | Score | Verdict |
| --- | --- | --- |
| Events | 1.7 | Keep and extend; not production-ready for reliable delivery |
| Jobs | 2.4 | Keep; wire the durable path before claiming production queueing |
| Workflows | 3.5 | Keep the engine; harden the wrapper |
| Cross-cutting | 2.9 | Improve metadata, tenancy, observability, tests |

The framework has a coherent, well-typed, Bun-running in-process execution
layer. It does **not** yet have a reliable asynchronous execution layer across
process boundaries. The gap is concentrated in durability, idempotency,
distributed coordination, tenancy and observability, not in API design.
