import { expect, test } from "bun:test";
import { KwivaError } from "@kwiva/core";

import { defineWorkflow } from "../definition";
import { withWorkflows } from "../testing";
import {
  getWorkflowsClient,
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
