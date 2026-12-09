import { expect, test } from "bun:test";
import { KwivaError } from "@kwiva/core";

import { defineWorkflow } from "../definition";
import { createMemoryBackend } from "../engine";
import { withWorkflows } from "../testing";
import {
  getWorkflowsClient,
  getWorkflowsRuntime,
  initWorkflows,
  registerWorkflows,
  resetWorkflows,
  sendWorkflowSignal,
} from "./runtime";

const DoubleWorkflow = defineWorkflow<number, { value: number }>(
  { name: "double" },
  async ({ input, step }) => {
    const value = await step.run({ name: "double" }, () => input * 2);
    return { value };
  }
);

test("a started workflow runs through a worker and returns a result", async () => {
  await withWorkflows([DoubleWorkflow], async () => {
    const handle = await DoubleWorkflow.start(21);
    expect(await handle.result({ timeoutMs: 5_000 })).toEqual({ value: 42 });
  });
});

test("registration is idempotent by name and version", async () => {
  await withWorkflows(
    [DoubleWorkflow],
    async ({ runtime }) => {
      expect(registerWorkflows([DoubleWorkflow])).toBe(0);
      expect(runtime.definitions.size).toBe(1);
    },
    { autostart: false }
  );
});

test("signals and reset behave predictably", async () => {
  await withWorkflows(
    [],
    async () => {
      expect(await sendWorkflowSignal({ signal: "nobody:waiting" })).toEqual({
        workflowRunIds: [],
      });
    },
    { autostart: false }
  );
  await resetWorkflows();
  expect(() => getWorkflowsClient()).toThrow(KwivaError);
});

test("concurrent withWorkflows calls keep separate runtime scopes", async () => {
  const A = defineWorkflow({ name: "a" }, async () => "a");
  const B = defineWorkflow({ name: "b" }, async () => "b");
  let releaseA: () => void = () => {};
  let enteredA: () => void = () => {};
  const gateA = new Promise<void>((resolve) => {
    releaseA = resolve;
  });
  const aEntered = new Promise<void>((resolve) => {
    enteredA = resolve;
  });
  const results: string[] = [];

  const a = withWorkflows(
    [A],
    async ({ runtime }) => {
      enteredA();
      await gateA;
      expect(getWorkflowsRuntime()).toBe(runtime);
      results.push(`a:${runtime.definitions.size}`);
    },
    { autostart: false }
  );

  await aEntered;

  const b = withWorkflows(
    [B],
    async ({ runtime }) => {
      expect(getWorkflowsRuntime()).toBe(runtime);
      results.push(`b:${runtime.definitions.size}`);
      releaseA();
    },
    { autostart: false }
  );

  await Promise.all([a, b]);
  expect(results.sort()).toEqual(["a:1", "b:1"]);
});

test("initWorkflows stops the previous backend", async () => {
  const first = createMemoryBackend();
  let stopped = 0;
  const tracked = new Proxy(first, {
    get(target, property, receiver) {
      if (property === "stop") {
        return async () => {
          stopped += 1;
          await target.stop();
        };
      }
      return Reflect.get(target, property, receiver);
    },
  });

  await initWorkflows(
    { postgres: { url: "postgres://memory" } },
    { backend: tracked }
  );
  await initWorkflows(
    { postgres: { url: "postgres://memory" } },
    { backend: createMemoryBackend() }
  );
  expect(stopped).toBe(1);
  await resetWorkflows();
});
