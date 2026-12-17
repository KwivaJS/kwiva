// Envelope codec: metadata must survive the pg-boss round trip.

import { describe, expect, test } from "bun:test";

import { defineJob } from "@kwivajs/jobs";
import type { QueuedJobRecord } from "@kwivajs/jobs";

import {
  buildJobIndex,
  decodeEnvelope,
  envelopeOf,
  recordOf,
} from "./envelope";

describe("pg-boss envelope", () => {
  test("round-trips execution metadata", () => {
    const job = defineJob({ handler: () => undefined });
    const record: QueuedJobRecord = {
      id: "record-1",
      job,
      input: { id: 1 },
      queue: "default",
      runAt: 5,
      attempts: 2,
      enqueuedAt: 1,
      priority: 3,
      metadata: {
        tenantId: "acme",
        actor: { id: "user-1", type: "user" },
        correlationId: "corr-1",
        traceId: "trace-1",
      },
    };
    const envelope = envelopeOf(record, buildJobIndex({ send: job }));
    expect(envelope.metadata).toEqual(record.metadata);
    const restored = recordOf(envelope, job);
    expect(restored.metadata).toEqual(record.metadata);
    expect(restored.input).toEqual({ id: 1 });
  });

  test("records the job version and refuses a mismatched handler", () => {
    const v2 = defineJob({ version: 2, handler: () => undefined });
    const envelope = envelopeOf(
      {
        id: "record-2",
        job: v2,
        input: undefined,
        queue: "default",
        runAt: 0,
        attempts: 0,
        enqueuedAt: 0,
        priority: 0,
      },
      buildJobIndex({ send: v2 })
    );
    expect(envelope.jobVersion).toBe(2);
    expect(() => decodeEnvelope(envelope, { send: v2 })).not.toThrow();

    const v1 = defineJob({ version: 1, handler: () => undefined });
    expect(() => decodeEnvelope(envelope, { send: v1 })).toThrow(
      "version mismatch"
    );
  });
});
