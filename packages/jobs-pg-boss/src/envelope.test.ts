// Envelope codec: metadata must survive the pg-boss round trip.

import { describe, expect, test } from "bun:test";

import { defineJob } from "@kwiva/jobs";
import type { QueuedJobRecord } from "@kwiva/jobs";

import { buildJobIndex, envelopeOf, recordOf } from "./envelope";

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
});
