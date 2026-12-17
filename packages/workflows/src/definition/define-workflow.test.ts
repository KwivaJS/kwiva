import { expect, test } from "bun:test";
import { KwivaError } from "@kwivajs/core";

import { defineWorkflow, isWorkflowDefinition } from "./define-workflow";

test("defineWorkflow keeps a stable durable spec", () => {
  const GreetWorkflow = defineWorkflow(
    { name: "greet" },
    async ({ input, step }) =>
      step.run({ name: "shout" }, () => String(input).toUpperCase())
  );
  expect(GreetWorkflow.spec.name).toBe("greet");
  expect(GreetWorkflow.name).toBe("greet");
  expect(isWorkflowDefinition(GreetWorkflow)).toBe(true);
  expect(isWorkflowDefinition({ spec: { name: "x" }, fn: 1 })).toBe(false);
});

test("defineWorkflow rejects invalid definitions", () => {
  expect(() => defineWorkflow({ name: "" }, async () => null)).toThrow(
    KwivaError
  );
  expect(() =>
    defineWorkflow({ name: "x" }, null as unknown as () => Promise<null>)
  ).toThrow(KwivaError);
});

test("start requires an initialized runtime", async () => {
  const PingWorkflow = defineWorkflow({ name: "ping" }, async () => "pong");
  await expect(PingWorkflow.start()).rejects.toThrow(/not initialized/);
});
