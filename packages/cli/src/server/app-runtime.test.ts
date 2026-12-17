import { describe, expect, test } from "bun:test";
import type {
  ConfigDefinition,
  JobsRuntimeLike,
  UnitRegistry,
} from "@kwivajs/core";
import {
  createMemoryOutboxStore,
  createMemoryQueue,
  defineJob,
  enqueueOutbox,
  resetDefaultEngine,
  resetOutboxStore,
  setDefaultEngine,
  setOutboxStore,
} from "@kwivajs/jobs";
import { defineWorkflow, withWorkflows } from "@kwivajs/workflows";

import { startAppRuntime } from "./app-runtime";

const emptyConfig = {} as ConfigDefinition;
const emptyRegistry = { workflows: [], tasks: [] } as unknown as UnitRegistry;

const Probe = defineWorkflow<{ value: string }, string>(
  { name: "runtime-probe", version: "1" },
  async ({ input, step }) => step.run({ name: "echo" }, () => input.value)
);

describe("startAppRuntime", () => {
  test("starts and stops the queue loops", async () => {
    const runtime = await startAppRuntime(emptyConfig, emptyRegistry);
    expect(runtime.enabled).toBe(true);
    await runtime.stop();
  });

  test("skips the workflow worker when no runtime is initialized", async () => {
    const runtime = await startAppRuntime(emptyConfig, emptyRegistry, {
      jobs: false,
      workflowWorker: true,
    });
    expect(runtime.enabled).toBe(false);
    await runtime.stop();
  });

  test("relays the configured outbox on the interval", async () => {
    const store = createMemoryOutboxStore();
    setOutboxStore(store);
    setDefaultEngine(createMemoryQueue());
    const Job = defineJob({ handler: () => undefined });
    await enqueueOutbox(Job, undefined, { store });
    expect(store.size()).toBe(1);

    const runtime = await startAppRuntime(
      { jobs: { outboxRelayMs: 5 } } as unknown as ConfigDefinition,
      emptyRegistry
    );
    try {
      for (let attempt = 0; attempt < 200 && store.size() > 0; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(store.size()).toBe(0);
    } finally {
      await runtime.stop();
      resetOutboxStore();
      resetDefaultEngine();
    }
  });

  test("uses the app-composed job runtime for worker and relay", async () => {
    let started = 0;
    let stopped = 0;
    let drained = 0;
    const fake: JobsRuntimeLike = {
      engine: createMemoryQueue(),
      startWorker: () => {
        started += 1;
        return {
          stop: async () => {
            stopped += 1;
          },
        };
      },
      drainOutbox: async () => {
        drained += 1;
      },
      close: async () => undefined,
    };
    const runtime = await startAppRuntime(
      { jobs: { outboxRelayMs: 5 } } as unknown as ConfigDefinition,
      emptyRegistry,
      { jobsRuntime: fake }
    );
    await new Promise((resolve) => setTimeout(resolve, 25));
    await runtime.stop();
    expect(started).toBe(1);
    expect(stopped).toBe(1);
    expect(drained).toBeGreaterThan(0);
  });

  test("starts a workflow worker inside an initialized runtime", async () => {
    await withWorkflows(
      [Probe],
      async () => {
        const runtime = await startAppRuntime(emptyConfig, emptyRegistry, {
          jobs: false,
          workflowWorker: true,
        });
        expect(runtime.enabled).toBe(true);
        await runtime.stop();
      },
      { autostart: false }
    );
  });
});
