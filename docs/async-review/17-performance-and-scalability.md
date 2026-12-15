# 17 — Performance and Scalability

Status: Phase 17 output. Measured 2026-12-11 on this machine. Scripts and raw
output are committed under `docs/async-review/bench/`.
The 2026-12-15 re-measurement in §7 supersedes the numbers in §2 and the
severities in §6.

## 1. Environment

| Item | Value |
| --- | --- |
| Runtime | Bun 1.4.0 (Windows x64) |
| CPU | 11th Gen Intel Core i5-1135G7 @ 2.40 GHz, 8 logical cores |
| Memory | 16 GB |
| Backends | In-memory queue/outbox; OpenWorkflow in-memory backend |
| Reproduce | `bun docs/async-review/bench/async-bench.ts`, `workflow-throughput.ts`, `backlog.ts` |

Method: per-operation wall time with `performance.now()`, warmup before
sampling, percentiles over sorted samples. Timer resolution on Windows is
coarse, so sub-millisecond figures are order-of-magnitude only. Aggregate rows
(worker, drain, workflow) have no per-op percentiles by construction (`n/a`).

## 2. Raw results

| Benchmark | Ops | Total | Ops/s | Avg | p50 | p95 | p99 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| event.emit, 1 listener | 5 000 | 34.7 ms | 144 143 | 0.0069 ms | 0.0015 | 0.0052 | 0.0234 |
| event.emit, 10 listeners | 5 000 | 18.8 ms | 266 001 | 0.0038 ms | 0.0023 | 0.0062 | 0.0113 |
| event.emitUntil, 10 listeners | 5 000 | 11.4 ms | 439 947 | 0.0023 ms | 0.0013 | 0.0033 | 0.0069 |
| job.dispatch (memory enqueue + ack) | 5 000 | 6.7 ms | 747 284 | 0.0013 ms | 0.0010 | 0.0024 | 0.0095 |
| worker.process 1 000 noop, concurrency 4 | 1 000 | 1 528 ms | 654 | 1.53 ms | n/a | n/a | n/a |
| outbox.enqueueOutbox | 2 000 | 25.6 ms | 78 201 | 0.0128 ms | 0.0016 | 0.0045 | 0.0202 |
| outbox.drainOutbox, 2 000 rows | 2 050 | 23.7 ms | 86 578 | 0.0116 ms | n/a | n/a | n/a |
| workflow 3-step run, sequential | 25 | 25 120 ms | 1.0 | 1 004.8 ms | 1 003.6 | 1 010.7 | 1 016.4 |
| workflow 3-step, 50 concurrent, concurrency 10 | 50 | 1 227 ms | 40.7 | — | — | — | — |
| memory `due()` with 100 000 pending | 10 | 188 ms | 53 | 18.8 ms | 18.8 | — | max 67.5 |

Heap delta over the first run: 2.8 MB (not a leak proof).

## 3. Analysis

### 3.1 Framework overhead is small

Event fan-out and job dispatch are microsecond-scale. The event numbers are
noisy across configurations (the 1-listener case measured slower than the
10-listener case), which shows the measurement is dominated by timer overhead
and JIT, not by listener count. Treat them as "tens of thousands to hundreds of
thousands of operations per second", not as precise scaling data.

`emitUntil` is cheaper than `emit` in this noop benchmark because it avoids
allocating the concurrent promise fan-out.

### 3.2 The worker is poll-cadence-bound

654 noop jobs/s at concurrency 4 and `pollMs: 1` is far below what the handler
cost allows. The loop admits at most `concurrency` jobs per poll and reschedules
on a timer; timer granularity and poll scheduling dominate. Raising concurrency
and using a push/lease-based acquisition would change this far more than
optimizing the handler path.

### 3.3 Memory engine `due()` is O(n log n) per poll and allocates

At 100 000 pending records, a single `due()` call costs **18.8 ms p50** (67.5 ms
max). The worker calls it every poll (default 100 ms), so an idle backlog of
100k jobs burns ~19% of a core and allocates a 100k-element array each time
(`queue/engine.ts:98-111`). This does not scale past a few hundred thousand
pending jobs in one process.

### 3.4 Workflow latency is dominated by the engine's poll sleep

Sequential 3-step runs average ~1.005 s because OpenWorkflow's worker sleeps
1 000 ms when it finds no more work (`openworkflow/dist/worker/worker.js:132`).
Throughput with 50 concurrent runs at concurrency 10 is 40.7 runs/s, so the
engine parallelizes well; the ~1 s figure is a latency floor per idle poll, not
a throughput ceiling. Kwiva's adapter adds no measurable cost.

### 3.5 Serialization and backend overhead

Not measured in this pass: JSON serialization of large payloads, pg-boss round
trips, and PGLite/Postgres contention. The in-memory numbers above exclude them
entirely.

## 4. Stress and failure testing

Not executed in this audit. Required scenarios and the reason each matters:

| Scenario | Expected outcome to verify |
| --- | --- |
| Large event volume | No unbounded memory growth in subscriber registries |
| Large queue backlog | `due()` cost; documented above at 100k |
| High worker concurrency | Event-loop saturation, CPU-bound handlers |
| Long-running jobs | Timeout abandonment, shutdown drain |
| Long-running workflows | Lease expiry and duplicate execution |
| Large workflow histories | Replay cost and step-limit behavior |
| High-frequency scheduling | Same-minute duplicate dispatch |
| Worker restart | No lost or double-executed pg-boss jobs |
| Application crash | Outbox replay, no lost events |
| Database disconnection | Worker backoff, no poison loop |
| Duplicate event delivery | Inbox dedupe (not implemented) |
| Lock expiration | Concurrent duplicate execution |
| Retry storms | `JobReleaseError` loops and nested workflow/job retries |
| Queue contention | Priority starvation |

## 5. Bottleneck ranking

1. No durable acquisition/lease path (correctness + throughput).
2. O(n log n) full scan per poll in the memory engine.
3. Poll-cadence-limited worker throughput.
4. In-process retry sleeps holding concurrency slots.
5. Workflow poll-sleep latency floor (engine-owned, mitigated by concurrency).

## 6. Findings

| ID | Severity | Finding | Evidence |
| --- | --- | --- | --- |
| PERF-01 | HIGH | Memory `due()` scans and sorts the entire backlog every poll: 18.8 ms p50 at 100k | `queue/engine.ts:98-111`; `bench/backlog.ts` |
| PERF-02 | HIGH | Worker throughput is poll-bound (654 noop/s at c=4) | `bench/async-bench.ts` |
| PERF-03 | MEDIUM | Workflow latency floor ~1 s per idle poll; throughput 40.7 runs/s at concurrency 10 | engine `worker.js:132`; `bench/workflow-throughput.ts` |
| PERF-04 | MEDIUM | No serialization/DB/backend benchmarks; production path unmeasured | this audit |
| PERF-05 | POSITIVE | In-memory framework overhead is microsecond-scale | measured table |

## 7. Re-measured baseline (2026-12-15)

After the async lease-based queue rewrite, retries moved to the backend and the
event envelope landed. Raw output: `bench/results-2026-12-15.txt`.

| Benchmark | Ops | Ops/s | Avg | p50 | p95 | p99 |
| --- | --- | --- | --- | --- | --- | --- |
| event.emit, 1 listener | 5 000 | 309 364 | 0.0032 ms | 0.0016 | 0.0053 | 0.0111 |
| event.emit, 10 listeners | 5 000 | 188 117 | 0.0053 ms | 0.0033 | 0.0102 | 0.0161 |
| event.emitUntil, 10 listeners | 5 000 | 327 929 | 0.0030 ms | 0.0022 | 0.0047 | 0.0077 |
| job.dispatch (memory enqueue + ack) | 5 000 | 302 559 | 0.0033 ms | 0.0021 | 0.0062 | 0.0172 |
| worker.process 1 000 noop, c=4 | 1 000 | 2 216 | 0.451 ms | n/a | n/a | n/a |
| outbox.enqueueOutbox | 2 000 | 661 945 | 0.0015 ms | 0.0011 | 0.0024 | 0.0150 |
| outbox.drainOutbox, 2 000 rows | 2 050 | 776 839 | 0.0013 ms | n/a | n/a | n/a |
| workflow 3-step, sequential | 25 | 1.0 | 1 000.9 ms | 1 000.9 | 1 001.6 | 1 002.0 |
| workflow 3-step, 50 concurrent, c=10 | 50 | 49.6 | — | — | — | — |
| memory `due()` with 100 000 pending | 10 | 153 | 6.52 ms | 6.52 | — | max 16.2 |

Heap delta: 0.5 MB.

Changed conclusions:

- **PERF-02 (worker throughput) is improved, not resolved**: 654 → 2 216
  noop jobs/s. The poll loop is still cadence-bound; a push/reserve loop or
  higher concurrency would raise it further.
- **PERF-01 remains**: `due()` still scans and sorts the whole backlog, now
  6.52 ms p50 at 100k (down from 18.8 ms). Called every poll, that is still
  O(n log n) per tick and will not scale to millions of pending records.
- **PERF-03 remains**: sequential workflow runs are pinned at ~1 s by the
  engine's poll sleep; concurrent throughput improved to 49.6 runs/s at
  concurrency 10.
- **PERF-05 confirmed**: event dispatch and job enqueue are in the hundreds of
  thousands of operations per second on this machine.
