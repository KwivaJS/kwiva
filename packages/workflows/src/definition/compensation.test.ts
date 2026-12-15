import { expect, test } from "bun:test";

import type { OwStep } from "../engine";
import { withWorkflows } from "../testing";
import {
  CompensationError,
  runWithCompensation,
  useCompensation,
} from "./compensation";
import { defineWorkflow } from "./define-workflow";

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

test("compensations run in reverse registration order", async () => {
  const events: string[] = [];
  const Workflow = defineWorkflow(
    { name: "compensate-order" },
    async ({ step }) => {
      const compensation = useCompensation(step);
      compensation.add(() => {
        events.push("first");
      });
      compensation.add(() => {
        events.push("second");
      });
      compensation.add(() => {
        events.push("third");
      });
      throw new Error("boom");
    }
  );

  await withWorkflows([Workflow], async () => {
    const handle = await Workflow.start();
    await expect(handle.result({ timeoutMs: 5_000 })).rejects.toThrow("boom");
  });
  expect(events).toEqual(["third", "second", "first"]);
});

test("a failed compensation still runs the rest and attaches to the original error", async () => {
  const events: string[] = [];
  const Workflow = defineWorkflow(
    { name: "compensate-failure" },
    async ({ step }) => {
      const compensation = useCompensation(step);
      compensation.add(() => {
        events.push("first");
      });
      compensation.add(
        () => {
          events.push("second");
          throw new Error("compensation failed");
        },
        { retryPolicy: { maximumAttempts: 1 } }
      );
      compensation.add(() => {
        events.push("third");
      });
      throw new Error("workflow failed");
    }
  );

  await withWorkflows([Workflow], async () => {
    const handle = await Workflow.start();
    const error = await handle
      .result({ timeoutMs: 5_000 })
      .catch((reason: unknown) => reason);
    // The durable boundary serializes errors, so the handle surfaces the
    // persisted message rather than the in-process CompensationError.
    expect(String(error)).toContain("compensation(s) failed");
    expect(String(error)).toContain("workflow failed");
  });
  expect(events).toEqual(["third", "second", "first"]);
});

test("CompensationError preserves the original error and records failures", async () => {
  const original = new Error("workflow failed");
  const compensationFailure = new Error("compensation failed");
  const step = {
    run: async (_config: { name: string }, run: () => unknown) => run(),
  } as unknown as OwStep;

  const error = await runWithCompensation(async () => {
    const compensation = useCompensation(step);
    compensation.add(() => {
      throw compensationFailure;
    });
    throw original;
  }).catch((reason: unknown) => reason);

  expect(error).toBeInstanceOf(CompensationError);
  if (!(error instanceof CompensationError)) throw new Error("unreachable");
  expect(error.workflowError).toBe(original);
  expect(error.cause).toBe(original);
  expect(error.errors[0]).toBe(original);
  expect(error.compensationFailures).toEqual([
    { index: 0, name: "compensate:0", error: compensationFailure },
  ]);
});

test("compensations do not run when the workflow succeeds", async () => {
  const events: string[] = [];
  const Workflow = defineWorkflow(
    { name: "compensate-success" },
    async ({ step }) => {
      const compensation = useCompensation(step);
      compensation.add(() => {
        events.push("cleanup");
      });
      return "ok";
    }
  );

  await withWorkflows([Workflow], async () => {
    const handle = await Workflow.start();
    expect(await handle.result({ timeoutMs: 5_000 })).toBe("ok");
  });
  expect(events).toEqual([]);
});

test("concurrent runs keep separate compensation scopes", async () => {
  const events: string[] = [];
  const gates = new Map<string, () => void>();
  const waits = new Map<string, Promise<void>>();
  const registered: string[] = [];
  const both = deferred();
  const tokens = ["a", "b"] as const;

  const Concurrent = defineWorkflow<string, string>(
    { name: "compensate-concurrent" },
    async ({ input, step }) => {
      const compensation = useCompensation(step);
      const wait = waits.get(input);
      if (wait === undefined) throw new Error(`missing gate for ${input}`);
      compensation.add(() => {
        events.push(`${input}:compensate`);
      });
      registered.push(input);
      if (registered.length === tokens.length) both.resolve();
      await wait;
      throw new Error(input);
    }
  );

  await withWorkflows([Concurrent], async () => {
    for (const token of tokens) {
      const gate = deferred();
      gates.set(token, gate.resolve);
      waits.set(token, gate.promise);
    }
    const handles = await Promise.all(
      tokens.map((token) => Concurrent.start(token))
    );
    const [handleA, handleB] = handles;
    if (handleA === undefined || handleB === undefined) {
      throw new Error("missing run handles");
    }
    await both.promise;

    gates.get("b")?.();
    await handleB.result({ timeoutMs: 5_000 }).catch(() => undefined);
    expect(events).toEqual(["b:compensate"]);

    gates.get("a")?.();
    await handleA.result({ timeoutMs: 5_000 }).catch(() => undefined);
    expect(events.sort()).toEqual(["a:compensate", "b:compensate"]);
  });
});
