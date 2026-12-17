// notify orchestration tests — channel selection, failure propagation,
// queue dispatch and after-commit deferral (all through the context seam).

import { afterEach, describe, expect, test } from "bun:test";

import {
  flushTransactionCommit,
  runInTransaction,
  runWithAfterResponse,
} from "@kwivajs/core";
import type { DispatchFn } from "@kwivajs/jobs";

import { defineNotification } from "../notification/define-notification";
import type { NotificationDefinition } from "../notification/types";

import {
  resetNotificationDeliveryContext,
  setNotificationDeliveryContext,
} from "./context";
import type { NotificationDeliveryRecord } from "./context";
import { notify } from "./notify";
import type { NotificationDeliveryJobInput } from "./notify";

const records: NotificationDeliveryRecord[] = [];

afterEach(() => {
  records.length = 0;
  resetNotificationDeliveryContext();
});

function recordingContext(): void {
  setNotificationDeliveryContext({
    deliver: (record) => {
      records.push(record);
    },
  });
}

const TwoChannelNotification = defineNotification<{ id: string }>({
  channels: ["mail", "database"],
  mail: (data) => ({ subject: "Hi", render: () => data.id }),
  database: (data) => ({ id: data.id }),
});

describe("notify", () => {
  test("delivers every declared channel in declaration order", async () => {
    recordingContext();
    await notify({ id: "u1" }, TwoChannelNotification, { id: "n1" });
    expect(records.map((record) => record.channel)).toEqual([
      "mail",
      "database",
    ]);
    expect(records[0]?.data).toEqual({ id: "n1" });
  });

  test("never runs a builder for an undeclared channel", async () => {
    recordingContext();
    let mailRuns = 0;
    const DatabaseOnlyNotification = defineNotification<{ id: string }>({
      channels: ["database"],
      database: (data) => ({ id: data.id }),
      mail: () => {
        mailRuns += 1;
        return { subject: "unused", render: () => "" };
      },
    });
    await notify({ id: "u1" }, DatabaseOnlyNotification, { id: "n1" });
    expect(mailRuns).toBe(0);
    expect(records.map((record) => record.channel)).toEqual(["database"]);
  });

  test("stops at the first channel failure and propagates it", async () => {
    setNotificationDeliveryContext({
      deliver: (record) => {
        records.push(record);
        if (record.channel === "mail") throw new Error("mail exploded");
      },
    });
    const failure = await notify({ id: "u1" }, TwoChannelNotification, {
      id: "n1",
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toBe("mail exploded");
    expect(records.map((record) => record.channel)).toEqual(["mail"]);
  });

  test("queue dispatches through the jobs seam when wired", async () => {
    const dispatched: Array<{ job: unknown; input: unknown }> = [];
    const jobs: DispatchFn = async (job, input) => {
      dispatched.push({ job, input: input as unknown });
      return "job-1";
    };
    setNotificationDeliveryContext({ jobs });
    const QueuedNotification = defineNotification<{ id: string }>({
      channels: ["database"],
      database: (data) => ({ id: data.id }),
      queue: true,
    });
    await notify({ id: "u1" }, QueuedNotification, { id: "n1" });
    expect(records).toHaveLength(0);
    expect(dispatched).toHaveLength(1);
    const input = dispatched[0]?.input as NotificationDeliveryJobInput;
    expect(input.data).toEqual({ id: "n1" });
    expect(input.notification).toBe(
      QueuedNotification as unknown as NotificationDefinition
    );
  });

  test("queue falls back to the after-response scope without jobs", async () => {
    recordingContext();
    const QueuedNotification = defineNotification<{ id: string }>({
      channels: ["database"],
      database: (data) => ({ id: data.id }),
      queue: true,
    });
    await runWithAfterResponse(async () => {
      await notify({ id: "u1" }, QueuedNotification, { id: "n1" });
      expect(records).toHaveLength(0);
    });
    expect(records).toHaveLength(1);
  });

  test("afterCommit holds delivery until the transaction commits", async () => {
    recordingContext();
    const DeferredNotification = defineNotification<{ id: string }>({
      channels: ["database"],
      database: (data) => ({ id: data.id }),
      afterCommit: true,
    });
    await runInTransaction("tx-1", async () => {
      await notify({ id: "u1" }, DeferredNotification, { id: "n1" });
      expect(records).toHaveLength(0);
      await flushTransactionCommit();
      expect(records).toHaveLength(1);
    });
  });

  test("afterCommit outside a transaction delivers immediately", async () => {
    recordingContext();
    const DeferredNotification = defineNotification<{ id: string }>({
      channels: ["database"],
      database: (data) => ({ id: data.id }),
      afterCommit: true,
    });
    await notify({ id: "u1" }, DeferredNotification, { id: "n1" });
    expect(records).toHaveLength(1);
  });
});
