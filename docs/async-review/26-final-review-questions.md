# 26 — Final Review Questions and Decisive Recommendation

Status: closing output. Answers are source-grounded in docs 00–25.

## Events

1. **Is the current event architecture sound?** As an in-process domain-event
   dispatcher, yes. As a reliable event system, no: it has no persistence,
   delivery guarantee, metadata or versioning.
2. **Are event contracts strongly typed and versionable?** Typed yes
   (generics + Standard Schema); versionable no.
3. **Are domain, integration and realtime events distinguished?** No. One
   generic mechanism; only broadcast metadata hints at realtime.
4. **Are dispatch semantics predictable?** Partly. `emit` is concurrent and
   awaited, but delivery can be deferred by config or an event flag.
5. **Are listener failures isolated and handled correctly?** Partly. The first
   failure surfaces; sibling failures are discarded; no timeout.
6. **Are events reliably published across transaction boundaries?** No. Events
   deliver inside the transaction, and `afterCommit` silently delivers
   immediately.
7. **Is a transactional outbox necessary?** Yes, for integration events.
8. **Is duplicate delivery handled safely?** No: no event IDs and no inbox.
9. **Are tenant and actor contexts propagated?** No.
10. **Can delivery be observed, inspected, replayed?** No; only failure logs.

## Jobs

11. **Is the job-definition API expressive enough?** Yes for v1: typed input,
    middleware, hooks, retries, timeout, unique, encryption.
12. **Is queue persistence reliable?** Not as shipped. The default is memory;
    pg-boss is durable but its acquisition path is not wired into the worker.
13. **Can multiple workers safely process the same queues?** In one process
    yes; across processes not proven and not wired.
14. **Are reservations and locks safe?** No. Claims are process-local; the
    durable lease exists but is unused; no heartbeat.
15. **Can abandoned jobs be recovered?** Only if pg-boss's lock expires **and**
    another process hydrates the job; nothing does that automatically.
16. **Are retries correctly implemented?** The backoff math is correct, but
    retries run in-process and attempt state is not persisted.
17. **Are idempotency guarantees sufficient?** No. Only pending-dispatch dedupe
    exists.
18. **Are timeouts and cancellation reliable?** No. Timeout abandons the
    handler; there is no abort signal.
19. **Is scheduling durable?** No. The scheduler has no persisted state or
    distributed lock and can double-dispatch.
20. **Are concurrency and rate limits distributed where required?** No; they
    are process-local.
21. **Can workers be independently deployed and gracefully shut down?**
    Independently yes (`queue:work`); shutdown drains but cannot interrupt
    retry sleeps and has no deadline.
22. **Is failure inspection and recovery sufficient?** No. The failed registry
    is in memory and dies with the process.

## Workflows

23. **Is the workflow execution model genuinely durable?** Yes, through
    OpenWorkflow's replay-and-history engine.
24. **Are completed steps persisted and skipped on recovery?** Yes.
25. **Can workflows resume after process failure?** Yes, via backend state and
    lease reclaim.
26. **Are retries and checkpoints reliable?** Engine-managed and structurally
    sound; Kwiva-level tests are thin.
27. **Are event and timed waits durable?** Yes: runs are parked with resume
    times or signal-wait context.
28. **Are branching and parallel execution handled?** Yes, as ordinary code
    with engine fencing for parallel branches.
29. **Can workflows be cancelled safely?** The engine supports it; Kwiva tests
    do not cover it and cancellation is not compensation.
30. **Are compensation and saga patterns necessary?** A small compensation
    helper is worthwhile for v1; a full saga engine is not.
31. **How should version changes be handled?** Version registry, version-pinned
    runs, and a drain check before retiring a version.
32. **Build a durable engine or integrate one?** Integrate now;
    re-evaluate only against explicit exit criteria.

## Cross-cutting

33. **Are the boundaries between events, jobs and workflows correct?**
    Conceptually yes. Ownership misses: the only outbox lives in jobs while the
    missing capability is event publication; event retry duplicates job retry.
34. **Are the three packages unnecessarily coupled?** No package coupling.
    The risk is the opposite: global injection seams that are never wired.
35. **Is ORM/HTTP integration safe?** Not fully: events ignore transactions,
    and tenant/actor/trace context is not propagated.
36. **Is startup and shutdown correctly managed?** Mostly explicit and
    side-effect-free, but fragmented across commands and lacking a shutdown
    deadline.
37. **Are tenant and actor boundaries enforced?** No.
38. **Is observability sufficient?** No: logs and in-process counters only.
39. **Major scalability bottlenecks?** Non-durable acquisition; O(n log n)
    full backlog scan per poll (18.8 ms at 100k); poll-cadence throughput;
    in-process retry sleeps; workflow poll latency.
40. **Most serious security and reliability risks?** No tenant isolation,
    unsigned queue envelopes, in-transaction event delivery, unwired durable
    worker, missing idempotency.
41. **Learn from Inngest?** Event-triggered durable functions and the
    step-memoization mental model.
42. **Learn from Temporal?** History/replay/signals, determinism rules and
    activity boundaries.
43. **Learn from BullMQ?** Queue lifecycle states, lock renewal, stalled-job
    recovery and shared rate limits.
44. **Learn from Laravel and Symfony Messenger?** Persisted failed jobs, real
    after-commit semantics, envelope stamps and a failure transport.
45. **Native vs delegated?** Native: envelope, outbox/inbox, durable queue
    worker, scheduler, metadata, observability. Delegate: workflow engine,
    Postgres queue mechanics (pg-boss), cron parsing, logging.
46. **Smallest set of changes for production-ready v1?** Envelope + core
    transaction integration + event outbox/inbox; async queue contract + lease
    worker + persisted attempts + failure store; scheduler leader lock;
    tenant/trace metadata; fault-injection tests.
47. **What should be deferred?** Exactly-once execution, a saga engine, an
    external broker, a workflow DSL, event sourcing, distributed token-bucket
    limiting.
48. **From scratch today?** The same shape: one local event bus with an
    envelope, a Postgres outbox/inbox, a durable lease-based queue worker, an
    integrated durable workflow engine, and one shared metadata module in core.
49. **Can the target architecture be introduced incrementally?** Yes. Every
    element lands inside an existing package; the roadmap is dependency-ordered
    with no big-bang rewrite.
50. **What objective tests would prove reliability under real failures?**
    The 13 fault-injection scenarios in doc 18 §4, plus two-process worker
    tests, tenant-isolation tests, outbox crash/replay tests, workflow version
    bump tests and the performance budgets from doc 17.

## Decisive engineering recommendation

**Retain and improve the existing three packages; introduce shared execution
semantics in `@kwivajs/core`; rebuild the durable jobs path and the event
reliability path; keep OpenWorkflow as the workflow engine.**

Reasons, with evidence:

- The API design, type safety, package boundaries and in-process execution are
  already good (docs 00, 04, 06, 21). A greenfield redesign would discard
  working, well-tested foundation for no gain.
- The critical gaps are concentrated: events are delivered inside
  transactions and lost on crash (docs 02, 05), and the durable queue's
  reservation path is not wired into the worker (docs 07, 08). Both are
  fixable inside the current packages.
- Workflow durability is real and belongs to a maintained engine (docs 11,
  12). Replacing it in v1 would be a large, risky build for no user-visible
  benefit.
- No new package, broker or engine is required by the target architecture
  (doc 23), so the migration is incremental and can be gated phase by phase
  (doc 25).

Not recommended: rebuilding all three subsystems, adopting a broker now, or
continuing to present the current implementation as production-ready
asynchronous execution. The first two are premature; the last is inaccurate.
