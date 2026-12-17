// Durable workflow integration on the embedded PGLite backend.
//
// Unlike the in-memory harness, this drives the real OpenWorkflow Postgres
// backend against PGLite: migrations, SQL adapter, transactions, sleeps,
// signals, and idempotency. No app boot is involved, so the test isolates the
// database engine itself.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { closeDatabase, configureDatabase, getPglite } from "@kwivajs/data";
import {
  defineWorkflow,
  initWorkflows,
  registerWorkflows,
  resetWorkflows,
  sendWorkflowSignal,
  startWorker,
  tickWorkflows,
  type WorkflowsConfig,
} from "@kwivajs/workflows";

const SECTION = {
  backend: "pglite",
  pglite: { schema: "openworkflow" },
  worker: { concurrency: 2, leaseDurationMs: 5_000 },
} satisfies WorkflowsConfig;

const Probe = defineWorkflow<{ marker: string }, string>(
  { name: "pglite-probe", version: "1" },
  async ({ input, step }) => {
    const first = await step.run({ name: "first" }, () => input.marker);
    await step.sleep("short-wait", "1ms");
    const second = await step.run({ name: "second" }, () => `${first}:done`);
    return second;
  }
);

const SignalProbe = defineWorkflow<{ marker: string }, string>(
  { name: "pglite-signal-probe", version: "1" },
  async ({ input, step }) => {
    await step.run({ name: "prepare" }, () => input.marker);
    const signal = await step.waitForSignal<{ by: string }>({
      name: "probe-signal",
      signal: `probe:${input.marker}`,
      timeout: 60_000,
    });
    return signal === null ? "timeout" : `acked:${signal.data.by}`;
  }
);

async function init(): Promise<void> {
  const pglite = getPglite();
  if (pglite === undefined) throw new Error("embedded database not open");
  await initWorkflows(SECTION, { pglite });
  registerWorkflows([Probe, SignalProbe]);
}

beforeAll(async () => {
  configureDatabase({ driver: "pglite" });
  await init();
}, 60_000);

afterAll(async () => {
  await resetWorkflows();
  await closeDatabase();
});

describe("workflows on embedded PGLite", () => {
  test("runs a workflow end to end with a sleep", async () => {
    const worker = await startWorker();
    try {
      const handle = await Probe.start({ marker: "run" });
      await tickWorkflows(worker, 6, 15);
      expect(await handle.result({ timeoutMs: 5_000 })).toBe("run:done");
    } finally {
      await worker.stop();
    }
  }, 30_000);

  test("keeps run state across a runtime restart and resumes on signal", async () => {
    const marker = crypto.randomUUID();
    const key = `probe:${marker}`;
    const worker = await startWorker();
    const started = await SignalProbe.start(
      { marker },
      { idempotencyKey: key }
    );
    const runId = started.workflowRun.id;
    await tickWorkflows(worker, 2, 10);
    await worker.stop();
    await resetWorkflows();

    // A fresh runtime (as after a dev-server restart) sees the same run.
    await init();
    const workerAfter = await startWorker();
    try {
      const resumed = await SignalProbe.start(
        { marker },
        { idempotencyKey: key }
      );
      expect(resumed.workflowRun.id).toBe(runId);
      await sendWorkflowSignal({
        signal: `probe:${marker}`,
        data: { by: "tester" },
        idempotencyKey: `probe:${marker}:1`,
      });
      await tickWorkflows(workerAfter, 6, 15);
      expect(await resumed.result({ timeoutMs: 5_000 })).toBe("acked:tester");
    } finally {
      await workerAfter.stop();
    }
  }, 30_000);

  test("runs concurrent workflows through one embedded connection", async () => {
    const worker = await startWorker();
    try {
      const handles = await Promise.all(
        ["a", "b", "c", "d"].map((marker) => Probe.start({ marker }))
      );
      await tickWorkflows(worker, 8, 15);
      const results = await Promise.all(
        handles.map((handle) => handle.result({ timeoutMs: 5_000 }))
      );
      expect(results.sort()).toEqual(["a:done", "b:done", "c:done", "d:done"]);
    } finally {
      await worker.stop();
    }
  }, 30_000);

  test("one idempotency key starts one run", async () => {
    const worker = await startWorker();
    try {
      const marker = `idem-${crypto.randomUUID()}`;
      const first = await Probe.start(
        { marker },
        { idempotencyKey: `probe:${marker}` }
      );
      const second = await Probe.start(
        { marker },
        { idempotencyKey: `probe:${marker}` }
      );
      expect(second.workflowRun.id).toBe(first.workflowRun.id);
      await tickWorkflows(worker, 6, 15);
      expect(await second.result({ timeoutMs: 5_000 })).toBe(`${marker}:done`);
    } finally {
      await worker.stop();
    }
  }, 30_000);
});
