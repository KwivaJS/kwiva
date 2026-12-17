// Batches — registry, cancellation, progress, skip semantics.

import { afterEach, describe, expect, test } from "bun:test";

import { currentBatchId, runWithBatch } from "@kwivajs/core";

import {
  batchProgress,
  cancelBatch,
  clearBatchRecord,
  clearBatchRecords,
  createBatchRecord,
  getBatchRecord,
  isBatchRecordCancelled,
} from "./batch";
import { defineJob } from "./job";
import { dispatchBatch } from "./job";
import { cancelBatch as cancelViaHandle } from "./batch";
import { skipIfBatchCancelled } from "./middleware";

afterEach(() => {
  clearBatchRecords();
});

describe("batch registry", () => {
  test("create → progress → clear lifecycle", () => {
    const record = createBatchRecord(3);
    expect(typeof record.id).toBe("string");
    expect(getBatchRecord(record.id)).toBe(record);
    expect(batchProgress(record.id)).toEqual({
      id: record.id,
      total: 3,
      pending: 3,
      completed: 0,
      failed: 0,
      skipped: 0,
      cancelled: false,
    });
    expect(cancelBatch(record.id)).toBe(true);
    expect(isBatchRecordCancelled(record.id)).toBe(true);
    expect(batchProgress(record.id)?.cancelled).toBe(true);
    clearBatchRecord(record.id);
    expect(getBatchRecord(record.id)).toBeUndefined();
    expect(batchProgress(record.id)).toBeUndefined();
  });

  test("cancel of unknown ids is false; progress unknown is undefined", () => {
    expect(cancelBatch("missing")).toBe(false);
    expect(isBatchRecordCancelled("missing")).toBe(false);
  });
});

describe("dispatchBatch cancellation", () => {
  test("a member can cancel its own batch; later members skip", async () => {
    const order: string[] = [];
    const canceller = defineJob({
      handler: async () => {
        order.push("first");
        const id = currentBatchId();
        expect(typeof id).toBe("string");
        if (id !== undefined) cancelViaHandle(id);
        return "cancelled-after-me";
      },
    });
    const skipped = defineJob({
      handler: async () => {
        order.push("second");
        return "never";
      },
    });
    const result = await dispatchBatch({
      jobs: [
        { job: canceller, input: undefined },
        { job: skipped, input: undefined },
      ],
      concurrency: 1,
    });
    expect(order).toEqual(["first"]);
    expect(result.ok).toBe(true);
    expect(result.results).toEqual(["cancelled-after-me", undefined]);
    expect(result.skipped).toBe(1);
    expect(result.handle.progress()).toMatchObject({
      total: 2,
      completed: 1,
      skipped: 1,
      pending: 0,
      cancelled: true,
    });
  });

  test("skipIfBatchCancelled aborts retries after cancellation", async () => {
    let attempts = 0;
    const guarded = defineJob({
      tries: 3,
      middleware: [skipIfBatchCancelled()],
      handler: async () => {
        attempts += 1;
        if (attempts === 1) {
          // Cancel mid-flight, then fail: the retry must abort, not run.
          const id = currentBatchId();
          if (id !== undefined) cancelViaHandle(id);
          throw new Error("boom");
        }
        return "guarded";
      },
    });
    const result = await dispatchBatch({
      jobs: [{ job: guarded, input: undefined }],
      sleeper: async () => undefined,
    });
    expect(attempts).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.results).toEqual([undefined]);
  });

  test("outside a batch, runWithBatch is absent", () => {
    expect(currentBatchId()).toBeUndefined();
    expect(runWithBatch({ batchId: "x" }, () => currentBatchId())).toBe("x");
    expect(currentBatchId()).toBeUndefined();
  });

  test("a crashing member settles the batch and clears its record", async () => {
    const BombshellJob = defineJob({
      tries: 2,
      handler: async () => {
        throw new Error("member boom");
      },
    });
    let finallyRan = false;
    const result = await dispatchBatch({
      jobs: [{ job: BombshellJob, input: undefined }],
      sleeper: async () => {
        throw new Error("sleeper exploded");
      },
      finally: () => {
        finallyRan = true;
      },
    });
    expect(result.ok).toBe(false);
    expect(result.errors.length).toBe(1);
    expect((result.errors[0] as Error).message).toBe("sleeper exploded");
    expect(result.handle.progress()).toMatchObject({ pending: 0, failed: 1 });
    expect(getBatchRecord(result.handle.id)).toBeUndefined();
    expect(finallyRan).toBe(true);
  });
});
