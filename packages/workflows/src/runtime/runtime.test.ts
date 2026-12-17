import { expect, test } from "bun:test";
import { ConflictError, KwivaError } from "@kwivajs/core";

import { defineWorkflow } from "../definition";
import { createMemoryBackend } from "../engine";
import { withWorkflows } from "../testing";
import {
  getRegisteredWorkflowVersions,
  getWorkflowsClient,
  getWorkflowsRuntime,
  initWorkflows,
  isWorkflowVersionRegistered,
  registerWorkflows,
  resetWorkflows,
  retireWorkflowVersion,
} from "./runtime";
import { sendWorkflowSignal } from "./commands";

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

test("the version registry tracks every name@version", async () => {
  const V1 = defineWorkflow(
    { name: "versioned", version: "1" },
    async () => "v1"
  );
  const V2 = defineWorkflow(
    { name: "versioned", version: "2" },
    async () => "v2"
  );
  await withWorkflows(
    [V1, V2],
    async ({ runtime }) => {
      expect(runtime.getRegisteredWorkflowVersions()).toEqual([
        { name: "versioned", version: "1" },
        { name: "versioned", version: "2" },
      ]);
      expect(getRegisteredWorkflowVersions()).toEqual(
        runtime.getRegisteredWorkflowVersions()
      );
      expect(runtime.isWorkflowVersionRegistered("versioned", "1")).toBe(true);
      expect(isWorkflowVersionRegistered("versioned", null)).toBe(false);
      expect(registerWorkflows([V1])).toBe(0);
    },
    { autostart: false }
  );
});

test("duplicate registration is idempotent only for the identical definition", async () => {
  const First = defineWorkflow(
    { name: "duplicate", version: "1" },
    async () => "first"
  );
  const Second = defineWorkflow(
    { name: "duplicate", version: "1" },
    async () => "second"
  );
  await withWorkflows(
    [First],
    async ({ runtime }) => {
      expect(registerWorkflows([First])).toBe(0);
      expect(() => registerWorkflows([Second])).toThrow(ConflictError);
      expect(runtime.isWorkflowVersionRegistered("duplicate", "1")).toBe(true);
      expect(runtime.definitions.size).toBe(1);
    },
    { autostart: false }
  );
});

test("retiring a version refuses while runs are in flight unless forced", async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let entered: () => void = () => {};
  const enteredGate = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const Waiting = defineWorkflow(
    { name: "retire-me", version: "1" },
    async ({ step }) => {
      await step.run({ name: "wait" }, async () => {
        entered();
        await gate;
      });
      return "done";
    }
  );

  await withWorkflows([Waiting], async ({ runtime }) => {
    const handle = await Waiting.start();
    await enteredGate;
    await expect(retireWorkflowVersion("retire-me", "1")).rejects.toThrow(
      ConflictError
    );
    expect(runtime.isWorkflowVersionRegistered("retire-me", "1")).toBe(true);
    expect(await retireWorkflowVersion("retire-me", "1", { force: true })).toBe(
      true
    );
    expect(runtime.isWorkflowVersionRegistered("retire-me", "1")).toBe(false);
    release();
    expect(await handle.result({ timeoutMs: 5_000 })).toBe("done");
  });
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
