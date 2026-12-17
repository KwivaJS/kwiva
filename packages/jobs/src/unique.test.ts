// Unique jobs — dedupe while pending, ttl holds past completion.

import { afterEach, describe, expect, test } from "bun:test";

import {
  flushTransactionCommit,
  flushTransactionRollback,
  runInTransaction,
} from "@kwivajs/core";

import { defineJob } from "./job";
import { dispatch } from "./job";
import {
  createMemoryQueue,
  getConnectionPriority,
  resetConnectionPriorities,
  resetDefaultEngine,
  setConnectionPriorities,
  setDefaultEngine,
} from "./queue";
import {
  claimUnique,
  clearUnique,
  releaseUnique,
  settleUnique,
  uniqueOwner,
} from "./queue";
import { startWorker } from "./worker";
import { clearFailed } from "./failed";

afterEach(() => {
  resetDefaultEngine();
  resetConnectionPriorities();
  clearUnique();
  clearFailed();
});

const jobWith = (
  opts: {
    key?: (input: unknown) => string;
    ttlMs?: number;
    afterCommit?: boolean;
    priority?: number;
  } = {}
) =>
  defineJob({
    tries: 1,
    handler: async (input: unknown) => input,
    ...(opts.key !== undefined || opts.ttlMs !== undefined
      ? {
          unique: {
            key: opts.key ?? ((input: unknown) => String(input)),
            ...(opts.ttlMs !== undefined ? { ttlMs: opts.ttlMs } : {}),
          },
        }
      : {}),
    ...(opts.afterCommit !== undefined
      ? { afterCommit: opts.afterCommit }
      : {}),
    ...(opts.priority !== undefined ? { priority: opts.priority } : {}),
  });

describe("unique tracker", () => {
  test("claim → owner → settle → release lifecycle", () => {
    expect(uniqueOwner("k")).toBeUndefined();
    claimUnique("k", "r1");
    expect(uniqueOwner("k")).toBe("r1");
    settleUnique("k", "r1", undefined);
    expect(uniqueOwner("k")).toBeUndefined();
  });

  test("ttl holds the completed id, then lapses", () => {
    let now = 1_000;
    claimUnique("k", "r1");
    settleUnique("k", "r1", 500, now);
    expect(uniqueOwner("k", now)).toBe("r1");
    now = 1_501;
    expect(uniqueOwner("k", now)).toBeUndefined();
  });

  test("settle/release ignore foreign record ids", () => {
    claimUnique("k", "r1");
    settleUnique("k", "r2", undefined);
    expect(uniqueOwner("k")).toBe("r1");
    releaseUnique("k", "r2");
    expect(uniqueOwner("k")).toBe("r1");
    releaseUnique("k", "r1");
    expect(uniqueOwner("k")).toBeUndefined();
  });
});

describe("dispatch unique", () => {
  test("duplicates return the pending record id", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    const job = jobWith({ key: (input) => `user:${String(input)}` });
    const first = await dispatch(job, "u1", { engine });
    const second = await dispatch(job, "u1", { engine });
    expect(second).toBe(first);
    expect(await engine.size()).toBe(1);
    const other = await dispatch(job, "u2", { engine });
    expect(other).not.toBe(first);
    expect(await engine.size()).toBe(2);
  });

  test("keys are namespaced by job identity", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    const JobA = defineJob({
      unique: { key: () => "shared" },
      handler: async () => "a",
    });
    const JobB = defineJob({
      unique: { key: () => "shared" },
      handler: async () => "b",
    });
    const a = await dispatch(JobA, undefined, { engine });
    const b = await dispatch(JobB, undefined, { engine });
    expect(b).not.toBe(a);
    expect(await engine.size()).toBe(2);
  });

  test("the key releases when the worker settles the record", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    const job = jobWith({ key: () => "only" });
    const first = await dispatch(job, "a", { engine });
    const worker = startWorker({
      engine,
      pollMs: 1,
      sleeper: async () => undefined,
    });
    await worker.stop();
    expect(await engine.size()).toBe(0);
    const second = await dispatch(job, "a", { engine });
    expect(second).not.toBe(first);
    expect(await engine.size()).toBe(1);
  });

  test("ttl holds the key past completion", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    const job = jobWith({ key: () => "held", ttlMs: 60_000 });
    const first = await dispatch(job, "a", { engine });
    const worker = startWorker({
      engine,
      pollMs: 1,
      sleeper: async () => undefined,
    });
    await worker.stop();
    const second = await dispatch(job, "a", { engine });
    expect(second).toBe(first);
    expect(await engine.size()).toBe(0);
  });

  test("defineJob validates unique options", () => {
    expect(() =>
      defineJob({
        handler: async () => undefined,
        unique: { key: "nope" as never },
      })
    ).toThrow(TypeError);
    expect(() =>
      defineJob({
        handler: async () => undefined,
        unique: { key: () => "k", ttlMs: 0 },
      })
    ).toThrow(TypeError);
    expect(() =>
      defineJob({
        handler: async () => undefined,
        priority: Number.NaN,
      })
    ).toThrow(TypeError);
  });
});

describe("dispatch afterCommit", () => {
  test("enqueues at once outside a transaction", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    const job = jobWith({ afterCommit: true });
    const id = await dispatch(job, "x", { engine });
    expect(await engine.has(id)).toBe(true);
  });

  test("defers to commit inside a transaction; drops on rollback", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    const job = jobWith();
    const committed = await runInTransaction("tx-commit", async () => {
      const id = await dispatch(job, "a", { engine, afterCommit: true });
      expect(await engine.has(id)).toBe(false);
      await flushTransactionCommit();
      return id;
    });
    expect(await engine.has(committed)).toBe(true);

    const dropped = await runInTransaction("tx-drop", async () => {
      const id = await dispatch(job, "b", { engine, afterCommit: true });
      await flushTransactionRollback();
      return id;
    });
    expect(await engine.has(dropped)).toBe(false);
  });

  test("per-dispatch afterCommit overrides the job default", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    const job = jobWith({ afterCommit: true });
    const id = await runInTransaction("tx-opt", async () => {
      const immediate = await dispatch(job, "a", {
        engine,
        afterCommit: false,
      });
      expect(await engine.has(immediate)).toBe(true);
      return immediate;
    });
    expect(await engine.has(id)).toBe(true);
  });
});

describe("priorities", () => {
  test("due() drains higher priorities first", async () => {
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    const job = jobWith();
    await dispatch(job, "low", { engine, priority: 1 });
    await dispatch(job, "high", { engine, priority: 10 });
    await dispatch(job, "mid", { engine, priority: 5 });
    const order = (await engine.due(Date.now())).map((record) => record.input);
    expect(order).toEqual(["high", "mid", "low"]);
  });

  test("job priority beats connection priority; connection beats zero", async () => {
    setConnectionPriorities({ urgent: 100 });
    expect(getConnectionPriority("urgent")).toBe(100);
    expect(getConnectionPriority("default")).toBe(0);
    const engine = createMemoryQueue();
    setDefaultEngine(engine);
    const plain = jobWith();
    const boosted = jobWith({ priority: 5 });
    await dispatch(plain, "a", { engine, queue: "urgent" });
    await dispatch(boosted, "b", { engine, queue: "default" });
    await dispatch(plain, "c", { engine, queue: "default" });
    const order = (await engine.due(Date.now())).map((record) => record.input);
    // urgent/connection(100) > boosted/job(5) > default(0).
    expect(order).toEqual(["a", "b", "c"]);
  });
});
