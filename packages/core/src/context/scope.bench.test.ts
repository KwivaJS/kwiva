// Micro-benchmark: one composite ALS entry vs five separate ALS entries.
//
// Records (via the test log) the per-operation cost on the running machine.
// No performance assertion is made: the point is the recorded number, since
// Q-RT1 in runtime-design.md must be answered with a measurement, not a claim.

import { describe, expect, test } from "bun:test";

import { createLogger } from "../logger/logger";
import { createAsyncLocalStorage } from "./async-storage";
import { createAppContext } from "./context";
import { currentScope, runWithScope } from "./scope";

const ITERATIONS = 100_000;
const WARMUP = 10_000;

function measure(fn: () => void): number {
  for (let index = 0; index < WARMUP; index += 1) fn();
  const start = performance.now();
  for (let index = 0; index < ITERATIONS; index += 1) fn();
  return performance.now() - start;
}

function nsPerOp(ms: number): number {
  return (ms * 1_000_000) / ITERATIONS;
}

describe("runtime scope benchmark", () => {
  test("one composite entry vs five separate entries", () => {
    const app = createAppContext(
      {},
      {},
      {},
      {},
      {},
      createLogger({ level: "error" })
    );
    const request = new Request("http://localhost/");
    const scope = {
      app,
      request,
      tenant: "acme",
      auth: { user: null },
      transaction: { id: "tx", commits: [], rollbacks: [] },
    };

    let sink = 0;
    const composite = (): void => {
      runWithScope(scope, () => {
        sink += currentScope()?.tenant === "acme" ? 1 : 0;
      });
    };

    const stores = [
      createAsyncLocalStorage<unknown>(),
      createAsyncLocalStorage<unknown>(),
      createAsyncLocalStorage<unknown>(),
      createAsyncLocalStorage<unknown>(),
      createAsyncLocalStorage<unknown>(),
    ];
    const separate = (): void => {
      stores[0]!.run(app, () =>
        stores[1]!.run(request, () =>
          stores[2]!.run("acme", () =>
            stores[3]!.run({ user: null }, () =>
              stores[4]!.run({ id: "tx" }, () => {
                sink += stores[2]!.getStore() === "acme" ? 1 : 0;
              })
            )
          )
        )
      );
    };

    const compositeMs = measure(composite);
    const separateMs = measure(separate);

    process.stdout.write(
      `[scope-bench] ${ITERATIONS} iterations: ` +
        `composite=${nsPerOp(compositeMs).toFixed(1)}ns/op ` +
        `separate5=${nsPerOp(separateMs).toFixed(1)}ns/op ` +
        `ratio=${(separateMs / compositeMs).toFixed(2)}x\n`
    );

    expect(sink).toBeGreaterThan(0);
    expect(compositeMs).toBeGreaterThan(0);
    expect(separateMs).toBeGreaterThan(0);
  });
});
