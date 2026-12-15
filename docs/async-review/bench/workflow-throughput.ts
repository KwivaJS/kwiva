// Audit benchmark: concurrent durable-workflow throughput on the in-memory
// backend. Run from the repo root:
//   bun docs/async-review/bench/workflow-throughput.ts
import { performance } from "node:perf_hooks";

import {
  defineWorkflow,
  withWorkflows,
} from "../../../packages/workflows/src/index.ts";

const runs = 50;

const ThreeStepWorkflow = defineWorkflow<{ n: number }, number>(
  { name: "bench-three-step-concurrent" },
  async ({ input, step }) => {
    const a = await step.run("a", async () => input.n + 1);
    const b = await step.run("b", async () => a + 1);
    return await step.run("c", async () => b + 1);
  }
);

await withWorkflows(
  [ThreeStepWorkflow],
  async () => {
    const start = performance.now();
    const handles = await Promise.all(
      Array.from({ length: runs }, (_, index) =>
        ThreeStepWorkflow.start({ n: index })
      )
    );
    const results = await Promise.all(
      handles.map((handle) => handle.result({ timeoutMs: 30_000 }))
    );
    const elapsed = performance.now() - start;
    console.log(
      JSON.stringify({
        runs,
        elapsedMs: Math.round(elapsed),
        runsPerSec: Number(((runs / elapsed) * 1000).toFixed(1)),
        firstResult: results[0],
        lastResult: results.at(-1),
      })
    );
  },
  { config: { worker: { concurrency: 10, leaseDurationMs: 30_000 } } }
);
