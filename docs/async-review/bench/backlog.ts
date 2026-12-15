// Audit benchmark: memory-engine backlog scan cost.
// Run from the repo root: bun docs/async-review/bench/backlog.ts
import { performance } from "node:perf_hooks";

import { createMemoryQueue, defineJob } from "../../../packages/jobs/src/index.ts";

const NoopJob = defineJob({ handler: () => "ok" });
const engine = createMemoryQueue();
const backlog = 100_000;
for (let index = 0; index < backlog; index += 1) {
  await engine.enqueue({
    job: NoopJob,
    input: undefined,
    queue: "default",
    runAt: 0,
    attempts: 0,
    enqueuedAt: index,
    priority: 0,
  });
}
const samples: number[] = [];
for (let pass = 0; pass < 10; pass += 1) {
  const start = performance.now();
  const due = await engine.due(Number.MAX_SAFE_INTEGER);
  samples.push(performance.now() - start);
  if (due.length !== backlog) throw new Error("unexpected due length");
}
const sorted = [...samples].sort((a, b) => a - b);
console.log(
  JSON.stringify({
    backlog,
    passes: samples.length,
    p50Ms: sorted[Math.floor(sorted.length / 2)],
    maxMs: sorted.at(-1),
  })
);
