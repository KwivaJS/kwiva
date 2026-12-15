# 19 — Framework and Engine Comparison

Status: Phase 19 output.

Verification note: this comparison is grounded in the documented execution
models and public source architecture of each system. It is an architectural
comparison, not a fresh line-by-line source audit of each external project in
this session. Statements about Kwiva are source-verified elsewhere in this
docset.

## 1. Inngest

Model: event-driven durable functions. An event is ingested by an event API,
matched against function triggers, and runs are driven step by step; each
`step.run` result is memoized so a re-execution skips completed steps. Runs are
queued and dispatched by the platform, with concurrency, throttling, debounce,
priority and `waitForEvent` built in.

Strengths: the developer writes ordinary TypeScript; durability and retries are
platform concerns; events are the first-class trigger contract; step memoization
is the whole mental model.

Limits: the execution substrate is an external service; you inherit its
operational and data model. That is not Kwiva's destination for v1.

What to learn: event-triggered durable execution and step memoization are the
right primitives; keep the app API ordinary and move durability behind it.

## 2. Temporal

Model: deterministic workflow code replaying an event-sourced history; side
effects must live in activities; workflow history, timers, signals, queries,
cancellation, versioning and task queues are first-class. Workers poll task
queues; the service owns history.

Strengths: the strongest durability and recovery semantics in the reference
set; explicit separation of deterministic orchestration and non-deterministic
activities; signals as durable external input.

Limits: operational weight (a cluster/service), a constrained programming model
(determinism), and worker/task-queue complexity.

What to learn: replay + history + signals is the correct durable model;
determinism rules must be documented. What not to copy: the cluster footprint
and the workflow DSL pressure. OpenWorkflow already gives Kwiva the replay
model with a Postgres backend.

## 3. BullMQ

Model: Redis-backed queues with Lua scripts for atomic moves between waiting,
active, delayed, prioritized, completed and failed sets; workers with
concurrency, locks and stalled-job recovery; repeatable jobs; rate limiting;
backoff; events.

Strengths: excellent operational model and throughput; stalled recovery is
explicit (lock renewal and re-queue); delayed/prioritized/repeatable jobs share
one storage model; Horizon-style visibility is possible.

Limits: Redis is a required piece of infrastructure; cross-resource
transactions are impossible (the classic outbox problem); exactly-once is not
claimed.

What to learn: queue records need lifecycle states and a stalled-job recovery
path; locks need renewal; rate limits must be shared. What not to copy: a
second infrastructure dependency purely for the queue.

## 4. Laravel Events and Queues

Model: synchronous and queued listeners; event discovery; `afterCommit`
dispatch; queued jobs with tries/backoff/timeout/middleware; chains, batches,
unique jobs; failed-jobs table; workers; Horizon for operational visibility.

Strengths: the developer-experience shape Kwiva already mirrors. Crucially,
Laravel persists failed jobs and exposes them across processes, and
`afterCommit` is a documented, working behavior.

Limits: PHP process model; queue semantics vary by driver; listeners are often
implicitly coupled to the container.

What to learn: the failed-job and after-commit semantics must be real, not
nominal; queued listeners should be jobs with job guarantees. What not to copy:
implicit container resolution.

## 5. Symfony Messenger

Model: message buses with middleware, transports, serialization, retry
configuration, failure transport, and dispatch semantics that distinguish
sync handling from transport handling. Envelopes carry stamps for metadata.

Strengths: explicit middleware pipeline; a failure transport (dead letter);
envelope stamps are a clean metadata carrier; transport abstraction is honest
about differing semantics.

Limits: configuration-heavy; no durable workflow orchestration.

What to learn: stamps/envelope metadata and a failure transport are simple,
proven shapes. What not to copy: over-generalized transport interfaces that
pretend all backends behave identically.

## 6. Trigger.dev and Hatchet

Trigger.dev: background jobs and durable workflows with a developer-first SDK,
run metadata, waits/tokens and observability. Hatchet: Postgres-backed queue and
workflow engine with durable task execution, concurrency and step-based DAG
execution.

Strengths: Postgres-backed durability is viable and operationally simpler than
a dedicated cluster; run/step history is central to the product experience;
human-in-the-loop waits are a first-class use case.

What to learn: a Postgres-backed engine is a legitimate architecture;
observability of runs and steps is part of the product, not an add-on; waiting
must be durable state, not a held worker.

## 7. Comparative answers

**What Kwiva should learn from each**

- Inngest: events as triggers; steps as memoized checkpoints; opinionated defaults.
- Temporal: replay/history/signals; determinism rules; activity boundaries.
- BullMQ: queue lifecycle states, lock renewal, stalled recovery, shared rate limits.
- Laravel: developer ergonomics; real after-commit, failed-job persistence, operational visibility.
- Symfony Messenger: envelopes with metadata; failure transport; honest transport capabilities.
- Trigger.dev/Hatchet: Postgres is enough; run observability is part of the feature.

**Which features justify native implementation**

- Event envelope + versioning + outbox/inbox.
- Durable queue contract with leases, heartbeats and persisted attempts.
- Distributed scheduler lock.
- Run/step inspection over the existing backend tables.
- Tenant/actor/trace context propagation.

**Which capabilities should be delegated**

- Durable workflow replay/state machine: OpenWorkflow for v1.
- SQL queue storage: pg-boss or a narrow Kwiva-owned Postgres queue.
- Cron parsing: croner.
- Logging: evlog.

**Which abstractions to avoid**

- A unified "execution engine" that pretends events, jobs and workflows are the
  same thing.
- A workflow DSL layered over TypeScript before a real need exists.
- Exactly-once claims.
- A backend interface that hides capability differences.
- A broker dependency added before an outbox proves insufficient.

**Simplest architecture that can provide the required durability**

Events (in-process domain bus with an envelope and an outbox for integration
events) → Jobs (durable queue with lease/heartbeat, outbox relay, distributed
scheduler) → Workflows (OpenWorkflow, with event/signal bridges and versioned
definitions) → Observability (run/step/job records plus trace context). Three
packages, one shared metadata module in core, no new broker.
