import { describe, expect, test } from "bun:test";

import { defineJob } from "./job";
import { failedJobs, resetFailedRegistry } from "./failed";
import { getDefaultEngine, getJobCipher, getOutboxStore } from "./queue";
import { createJobRuntime } from "./runtime";

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

async function until(check: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 2_000;
  while (!(await check()) && Date.now() < deadline) await sleep(5);
}

describe("createJobRuntime", () => {
  test("installs owned seams and restores the previous ones on dispose", () => {
    const beforeEngine = getDefaultEngine();
    const beforeOutbox = getOutboxStore();
    const beforeCipher = getJobCipher();
    const runtime = createJobRuntime({ cipherKey: "test-key" });
    runtime.install();
    expect(getDefaultEngine()).toBe(runtime.engine);
    expect(getOutboxStore()).toBe(runtime.outboxStore);
    expect(getJobCipher()).toBe(runtime.cipher);
    runtime.dispose();
    expect(getDefaultEngine()).toBe(beforeEngine);
    expect(getOutboxStore()).toBe(beforeOutbox);
    expect(getJobCipher()).toBe(beforeCipher);
  });

  test("two runtimes keep engines, outboxes and failed registries apart", async () => {
    resetFailedRegistry();
    const first = createJobRuntime();
    const second = createJobRuntime();
    const ok = defineJob({ handler: async () => "ok" });
    const bad = defineJob({
      handler: async () => {
        throw new Error("boom");
      },
    });

    const okId = await first.dispatch(ok, undefined);
    const badId = await first.dispatch(bad, undefined);
    expect(await first.engine.size()).toBe(2);
    expect(await second.engine.size()).toBe(0);
    expect(await second.engine.has(okId)).toBe(false);

    const worker = first.startWorker({ pollMs: 1, sleeper: async () => {} });
    await until(async () => (await first.engine.size()) === 0);
    await worker.stop();

    const firstFailures = await first.failedRegistry.list();
    expect(firstFailures.map((entry) => entry.id)).toEqual([badId]);
    expect(await second.failedRegistry.list()).toEqual([]);
    // The process-global registry is not the runtime's.
    expect(failedJobs().some((entry) => entry.id === badId)).toBe(false);

    await first.enqueueOutbox(ok, undefined);
    expect(first.outboxStore).not.toBe(second.outboxStore);
    await first.drainOutbox();
    expect(await first.engine.size()).toBe(1);
    expect(await second.engine.size()).toBe(0);
    await first.close();
  });

  test("close stops workers and the engine lifecycle", async () => {
    const runtime = createJobRuntime();
    const job = defineJob({ handler: async () => "ok" });
    await runtime.dispatch(job, undefined);
    const worker = runtime.startWorker({ pollMs: 1 });
    await until(async () => (await runtime.engine.size()) === 0);
    await runtime.close();
    expect(worker.stats().processed).toBe(1);
    expect(failedJobs()).toEqual([]);
  });
});
