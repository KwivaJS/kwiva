// Failed-job registry tests.

import { beforeEach, describe, expect, test } from "bun:test";

import {
  clearFailed,
  describeFailure,
  failedJobs,
  pruneFailed,
  recordFailed,
} from "./failed";
import { ValidationError } from "@kwivajs/core";

beforeEach(() => {
  clearFailed();
});

describe("failed registry", () => {
  test("records and queries failures oldest-first", () => {
    recordFailed({
      id: "a",
      queue: "default",
      attempts: 3,
      input: { n: 1 },
      error: "first",
      failedAt: 1000,
    });
    recordFailed({
      id: "b",
      queue: "mail",
      attempts: 1,
      input: undefined,
      error: "second",
      errorCode: "INTERNAL",
      failedAt: 2000,
    });
    const failed = failedJobs();
    expect(failed.map((entry) => entry.id)).toEqual(["a", "b"]);
    // Snapshot is a copy.
    expect(failed).not.toBe(failedJobs());
  });

  test("pruneFailed drops entries at or before the cutoff", () => {
    recordFailed({
      id: "old",
      queue: "default",
      attempts: 1,
      input: undefined,
      error: "old",
      failedAt: 1000,
    });
    recordFailed({
      id: "edge",
      queue: "default",
      attempts: 1,
      input: undefined,
      error: "edge",
      failedAt: 2000,
    });
    recordFailed({
      id: "new",
      queue: "default",
      attempts: 1,
      input: undefined,
      error: "new",
      failedAt: 3000,
    });
    // now=12000, olderThan=10000 → cutoff 2000: old + edge pruned.
    expect(pruneFailed(10_000, 12_000)).toBe(2);
    expect(failedJobs().map((entry) => entry.id)).toEqual(["new"]);
    expect(pruneFailed(10_000, 12_000)).toBe(0);
  });

  test("describeFailure keeps Kwiva codes and plain messages", () => {
    expect(describeFailure(new ValidationError("bad shape"))).toEqual({
      error: "bad shape",
      errorCode: "VALIDATION",
    });
    expect(describeFailure(new Error("plain"))).toEqual({ error: "plain" });
    expect(describeFailure("string blowup")).toEqual({
      error: "string blowup",
    });
  });
});
