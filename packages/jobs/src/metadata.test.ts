// Execution metadata propagation: dispatch captures the boundary context and
// the worker hands it to the handler.

import { describe, expect, test } from "bun:test";

import {
  runWithAuth,
  runWithRequest,
  runWithTenant,
  type ExecutionMetadata,
} from "@kwivajs/core";

import { defineJob } from "./job";
import { dispatch } from "./job";
import { createMemoryQueue } from "./queue";
import { startWorker } from "./worker";

function waitFor(predicate: () => boolean, timeoutMs = 2_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error("condition not met in time"));
      }
    }, 5);
  });
}

describe("job metadata", () => {
  test("captures tenant, actor and request context at dispatch", async () => {
    const engine = createMemoryQueue();
    let seen: ExecutionMetadata | undefined;
    const Job = defineJob({
      handler: (_input, ctx) => {
        seen = ctx.metadata;
      },
    });
    const request = new Request("http://localhost/", {
      headers: { "x-request-id": "req-1" },
    });

    await runWithTenant({ tenantId: "acme" }, () =>
      runWithAuth({ user: { id: "user-1" } }, () =>
        runWithRequest(request, () => dispatch(Job, undefined, { engine }))
      )
    );
    const worker = startWorker({ engine, pollMs: 5 });
    await waitFor(() => seen !== undefined);
    await worker.stop();

    expect(seen).toEqual({
      tenantId: "acme",
      actor: { id: "user-1", type: "user" },
      correlationId: "req-1",
      requestId: "req-1",
    });
  });

  test("captures nothing outside a boundary scope", async () => {
    const engine = createMemoryQueue();
    let seen: ExecutionMetadata | undefined;
    const Job = defineJob({
      handler: (_input, ctx) => {
        seen = ctx.metadata;
      },
    });
    await dispatch(Job, undefined, { engine });
    const worker = startWorker({ engine, pollMs: 5 });
    await waitFor(() => seen !== undefined);
    await worker.stop();
    expect(seen).toEqual({});
  });
});
