// Event bridge: triggerOn starts idempotent runs; emitFromStep publishes once.

import { describe, expect, test } from "bun:test";

import type { WorkflowRuntime } from "../runtime";
import { withWorkflows } from "../testing";
import { defineWorkflow } from "./define-workflow";
import {
  emitFromStep,
  setWorkflowEventPublisher,
  type WorkflowEventSource,
} from "./event-bridge";

interface FakeSource extends WorkflowEventSource {
  fire(payload: Record<string, unknown>, envelope?: unknown): Promise<void>;
  subscribed(): number;
}

function fakeSource(): FakeSource {
  const handlers = new Set<
    (payload: Record<string, unknown>, envelope?: unknown) => unknown
  >();
  return {
    on(_listener, handler) {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    },
    async fire(payload, envelope) {
      for (const handler of [...handlers]) await handler(payload, envelope);
    },
    subscribed: () => handlers.size,
  };
}

async function waitFor<T>(
  read: () => Promise<T[]>,
  predicate: (value: T) => boolean,
  label: string
): Promise<T> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const found = (await read()).find(predicate);
    if (found !== undefined) return found;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`${label} not found`);
}

function runs(runtime: WorkflowRuntime, name: string) {
  return runtime.backend
    .listWorkflowRuns({ workflowName: name, limit: 20 })
    .then((page) => page.data);
}

describe("workflow event bridge", () => {
  test("triggerOn maps the payload and starts one run per envelope", async () => {
    const source = fakeSource();
    const Triggered = defineWorkflow<{ ticketId: string }, string>(
      {
        name: "triggered",
        triggerOn: {
          event: source,
          input: (payload) => ({ ticketId: String(payload["ticketId"]) }),
        },
      },
      async ({ input, step }) =>
        step.run({ name: "echo" }, async () => input.ticketId)
    );

    await withWorkflows([Triggered], async ({ runtime }) => {
      expect(source.subscribed()).toBe(1);
      await source.fire({ ticketId: "t1" }, { id: "evt-1" });
      const run = await waitFor(
        () => runs(runtime, "triggered"),
        () => true,
        "run"
      );
      expect(run.input).toEqual({ ticketId: "t1" });
      expect(run.idempotencyKey).toBe("evt-1");
    });
  });

  test("a redelivered envelope does not start a second run", async () => {
    const source = fakeSource();
    const Triggered = defineWorkflow<Record<string, unknown>, string>(
      { name: "triggered-once", triggerOn: source },
      async ({ step }) => step.run({ name: "noop" }, async () => "ok")
    );

    await withWorkflows([Triggered], async ({ runtime }) => {
      await source.fire({ n: 1 }, { id: "evt-dup" });
      await source.fire({ n: 1 }, { id: "evt-dup" });
      await new Promise((resolve) => setTimeout(resolve, 30));
      const all = await runs(runtime, "triggered-once");
      expect(all).toHaveLength(1);
    });
  });

  test("emitFromStep publishes once inside a durable step", async () => {
    const published: Array<[string, Record<string, unknown>]> = [];
    const restore = setWorkflowEventPublisher((name, payload) => {
      published.push([name, payload]);
    });
    try {
      const Emitter = defineWorkflow<void, string>(
        { name: "emitter" },
        async ({ step }) => {
          await emitFromStep(step, "thing.happened", { n: 1 });
          return "done";
        }
      );
      await withWorkflows([Emitter], async () => {
        const handle = await Emitter.start(undefined);
        await handle.result({ timeoutMs: 5_000 });
      });
      expect(published).toEqual([["thing.happened", { n: 1 }]]);
    } finally {
      restore();
    }
  });
});
