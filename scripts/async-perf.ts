// Async subsystem performance gate.
//
// Reproducible, machine-tolerant budgets for @kwivajs/events and @kwivajs/jobs.
// This is a regression gate, not a capacity claim: budgets are deliberately
// far below measured values (see docs/async-review/17-performance-and-scalability.md).
// Run: `bun run perf:async`. Not part of `ci` to avoid flaky shared runners.

import { performance } from "node:perf_hooks";

import { defineEvent } from "../packages/events/src/index.ts";
import {
  createMemoryQueue,
  defineJob,
  dispatch,
  startWorker,
} from "../packages/jobs/src/index.ts";

const BUDGETS = {
  eventOpsPerSec: 20_000,
  dispatchOpsPerSec: 20_000,
  workerJobsPerSec: 200,
  due100kMs: 150,
} as const;

interface Measurement {
  readonly name: string;
  readonly value: number;
  readonly budget: number;
  readonly unit: string;
  readonly ok: boolean;
}

const measurements: Measurement[] = [];

function record(
  name: string,
  value: number,
  budget: number,
  unit: string
): void {
  const higherIsBetter = unit === "ops/s" || unit === "jobs/s";
  const ok = higherIsBetter ? value >= budget : value <= budget;
  measurements.push({ name, value, budget, unit, ok });
}

async function eventThroughput(): Promise<void> {
  const Event = defineEvent<{ n: number }>();
  for (let listener = 0; listener < 10; listener += 1) {
    Event.on(`l${String(listener)}`, () => undefined);
  }
  const ops = 2_000;
  for (let index = 0; index < 100; index += 1) await Event.emit({ n: index });
  const start = performance.now();
  for (let index = 0; index < ops; index += 1) await Event.emit({ n: index });
  const elapsed = performance.now() - start;
  record(
    "event.emit 10 listeners",
    (ops / elapsed) * 1000,
    BUDGETS.eventOpsPerSec,
    "ops/s"
  );
}

async function dispatchThroughput(): Promise<void> {
  const engine = createMemoryQueue();
  const Job = defineJob({ handler: () => "ok" });
  const ops = 2_000;
  for (let index = 0; index < 100; index += 1) {
    await dispatch(Job, undefined, { engine });
  }
  const start = performance.now();
  for (let index = 0; index < ops; index += 1) {
    const id = await dispatch(Job, undefined, { engine });
    await engine.ack(id);
  }
  const elapsed = performance.now() - start;
  record(
    "job.dispatch+ack",
    (ops / elapsed) * 1000,
    BUDGETS.dispatchOpsPerSec,
    "ops/s"
  );
}

async function workerThroughput(): Promise<void> {
  const engine = createMemoryQueue();
  const Job = defineJob({ handler: () => "ok" });
  const total = 500;
  for (let index = 0; index < total; index += 1) {
    await dispatch(Job, undefined, { engine });
  }
  const worker = startWorker({ engine, concurrency: 4, pollMs: 1 });
  const start = performance.now();
  while (worker.stats().processed < total) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  const elapsed = performance.now() - start;
  await worker.stop();
  record(
    "worker.process noop",
    (total / elapsed) * 1000,
    BUDGETS.workerJobsPerSec,
    "jobs/s"
  );
}

async function backlogScan(): Promise<void> {
  const engine = createMemoryQueue();
  const Job = defineJob({ handler: () => "ok" });
  const backlog = 100_000;
  for (let index = 0; index < backlog; index += 1) {
    await engine.enqueue({
      job: Job,
      input: undefined,
      queue: "default",
      runAt: 0,
      attempts: 0,
      enqueuedAt: index,
      priority: 0,
    });
  }
  const start = performance.now();
  const due = await engine.due(Number.MAX_SAFE_INTEGER);
  const elapsed = performance.now() - start;
  if (due.length !== backlog) throw new Error("unexpected due length");
  record("memory due() at 100k", elapsed, BUDGETS.due100kMs, "ms");
}

await eventThroughput();
await dispatchThroughput();
await workerThroughput();
await backlogScan();

const failed = measurements.filter((measurement) => !measurement.ok);
for (const measurement of measurements) {
  console.log(
    `${measurement.ok ? "ok  " : "FAIL"} ${measurement.name.padEnd(24)} ` +
      `${measurement.value.toFixed(1).padStart(10)} ${measurement.unit} ` +
      `(budget ${String(measurement.budget)})`
  );
}
if (failed.length > 0) {
  console.error(`\nasync perf gate failed: ${String(failed.length)} budget(s)`);
  process.exit(1);
}
console.log("\nasync perf gate passed");
