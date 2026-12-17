// Audit benchmark for @kwivajs/events, @kwivajs/jobs and @kwivajs/workflows.
// Run from the repo root: bun docs/async-review/bench/async-bench.ts
//
// This is an audit artifact: it does not modify production code. Numbers are
// for the in-memory backends on this machine and are not production capacity
// claims.

import { cpus, totalmem } from "node:os";
import { performance } from "node:perf_hooks";

import { defineEvent } from "../../../packages/events/src/index.ts";
import {
  createMemoryOutboxStore,
  createMemoryQueue,
  defineJob,
  dispatch,
  drainOutbox,
  enqueueOutbox,
  setOutboxStore,
  startWorker,
} from "../../../packages/jobs/src/index.ts";
import {
  defineWorkflow,
  withWorkflows,
} from "../../../packages/workflows/src/index.ts";

interface Stats {
  readonly name: string;
  readonly ops: number;
  readonly totalMs: number;
  readonly opsPerSec: number;
  readonly avgMs: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return sorted[index] ?? 0;
}

function summarize(name: string, samples: readonly number[]): Stats {
  const sorted = [...samples].sort((a, b) => a - b);
  const totalMs = sorted.reduce((sum, value) => sum + value, 0);
  const avgMs = totalMs / sorted.length;
  return {
    name,
    ops: sorted.length,
    totalMs,
    opsPerSec: 1000 / avgMs,
    avgMs,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
  };
}

const results: Stats[] = [];

function report(stats: Stats): void {
  results.push(stats);
  console.log(
    [
      stats.name.padEnd(38),
      `ops=${String(stats.ops).padStart(6)}`,
      `total=${stats.totalMs.toFixed(1)}ms`,
      `ops/s=${stats.opsPerSec.toFixed(0).padStart(8)}`,
      `avg=${stats.avgMs.toFixed(4)}ms`,
      `p50=${stats.p50Ms.toFixed(4)}`,
      `p95=${stats.p95Ms.toFixed(4)}`,
      `p99=${stats.p99Ms.toFixed(4)}`,
    ].join("  ")
  );
}

async function bench(
  name: string,
  ops: number,
  fn: (index: number) => Promise<unknown> | unknown,
  warmup = Math.min(100, Math.floor(ops / 10))
): Promise<void> {
  for (let index = 0; index < warmup; index += 1) await fn(index);
  const samples: number[] = [];
  for (let index = 0; index < ops; index += 1) {
    const start = performance.now();
    await fn(index);
    samples.push(performance.now() - start);
  }
  report(summarize(name, samples));
}

async function eventBenchmarks(): Promise<void> {
  const OneEvent = defineEvent<{ n: number }>();
  OneEvent.on("one", () => undefined);
  await bench("event.emit 1 listener", 5_000, (n) => OneEvent.emit({ n }));

  const TenEvent = defineEvent<{ n: number }>();
  for (let listener = 0; listener < 10; listener += 1) {
    TenEvent.on(`l${String(listener)}`, () => undefined);
  }
  await bench("event.emit 10 listeners", 5_000, (n) => TenEvent.emit({ n }));

  const UntilEvent = defineEvent<{ n: number }>();
  for (let listener = 0; listener < 10; listener += 1) {
    UntilEvent.on(`l${String(listener)}`, () => undefined);
  }
  await bench("event.emitUntil 10 listeners", 5_000, (n) =>
    UntilEvent.emitUntil({ n })
  );
}

async function jobBenchmarks(): Promise<void> {
  const engine = createMemoryQueue();
  const NoopJob = defineJob({ handler: () => "ok" });
  await bench(
    "job.dispatch (memory enqueue)",
    5_000,
    async () => {
      const id = await dispatch(NoopJob, undefined, { engine });
      engine.ack(id);
    },
    100
  );

  const workerEngine = createMemoryQueue();
  const total = 1_000;
  for (let index = 0; index < total; index += 1) {
    await dispatch(NoopJob, undefined, { engine: workerEngine });
  }
  const worker = startWorker({
    engine: workerEngine,
    pollMs: 1,
    concurrency: 4,
  });
  const start = performance.now();
  while (worker.stats().processed < total) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  const elapsed = performance.now() - start;
  await worker.stop();
  report({
    name: "worker.process 1000 noop (c=4)",
    ops: total,
    totalMs: elapsed,
    opsPerSec: (total / elapsed) * 1000,
    avgMs: elapsed / total,
    p50Ms: Number.NaN,
    p95Ms: Number.NaN,
    p99Ms: Number.NaN,
  });

  setOutboxStore(createMemoryOutboxStore());
  await bench(
    "outbox.enqueueOutbox",
    2_000,
    () => enqueueOutbox(NoopJob, undefined),
    50
  );
  const drainStart = performance.now();
  const drained = await drainOutbox({ engine: createMemoryQueue() });
  const drainMs = performance.now() - drainStart;
  report({
    name: "outbox.drainOutbox (2000 rows)",
    ops: drained.published,
    totalMs: drainMs,
    opsPerSec: (drained.published / drainMs) * 1000,
    avgMs: drainMs / drained.published,
    p50Ms: Number.NaN,
    p95Ms: Number.NaN,
    p99Ms: Number.NaN,
  });
}

async function workflowBenchmarks(): Promise<void> {
  const ThreeStepWorkflow = defineWorkflow<{ n: number }, number>(
    { name: "bench-three-step" },
    async ({ input, step }) => {
      const a = await step.run("a", async () => input.n + 1);
      const b = await step.run("b", async () => a + 1);
      return await step.run("c", async () => b + 1);
    }
  );
  await withWorkflows(
    [ThreeStepWorkflow],
    async () => {
      await bench(
        "workflow 3-step run (memory backend)",
        25,
        async (index) => {
          const handle = await ThreeStepWorkflow.start({ n: index });
          await handle.result({ timeoutMs: 10_000 });
        },
        3
      );
    },
    { config: { worker: { concurrency: 4, leaseDurationMs: 30_000 } } }
  );
}

async function main(): Promise<void> {
  const cpu = cpus()[0];
  console.log(
    JSON.stringify({
      runtime: `Bun ${Bun.version}`,
      platform: process.platform,
      arch: process.arch,
      cpu: cpu?.model ?? "unknown",
      cpuCount: cpus().length,
      totalMemGB: Math.round(totalmem() / 1024 / 1024 / 1024),
    })
  );
  const heapBefore = process.memoryUsage().heapUsed;
  await eventBenchmarks();
  await jobBenchmarks();
  await workflowBenchmarks();
  const heapAfter = process.memoryUsage().heapUsed;
  console.log(
    `heapUsed delta: ${((heapAfter - heapBefore) / 1024 / 1024).toFixed(1)} MB`
  );
  console.log(JSON.stringify({ results }, null, 2));
}

await main();
