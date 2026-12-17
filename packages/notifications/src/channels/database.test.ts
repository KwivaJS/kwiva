// Database channel tests — custom writer, handle insert, missing database.

import { afterEach, describe, expect, test } from "bun:test";

import type { DatabaseHandle } from "@kwivajs/data";

import {
  resetNotificationDeliveryContext,
  setNotificationDeliveryContext,
} from "../delivery/context";
import type { NotificationDatabaseMeta } from "../delivery/context";
import { NotificationDeliveryError } from "../delivery/errors";
import { notify } from "../delivery/notify";
import { defineNotification } from "../notification/define-notification";

import { NOTIFICATIONS_TABLE } from "./database";

afterEach(() => {
  resetNotificationDeliveryContext();
});

const StoredNotification = defineNotification<{ title: string }>({
  channels: ["database"],
  database: (data, notifiable) => ({
    title: data.title,
    userId: notifiable.id,
  }),
});

describe("database notification channel", () => {
  test("hands the row and metadata to a custom writer", async () => {
    const writes: Array<{
      record: Record<string, unknown>;
      meta: NotificationDatabaseMeta;
    }> = [];
    setNotificationDeliveryContext({
      database: (record, meta) => {
        writes.push({ record, meta });
      },
    });
    await notify({ id: "u1" }, StoredNotification, { title: "Hello" });
    expect(writes[0]?.record).toEqual({ title: "Hello", userId: "u1" });
    expect(Object.is(writes[0]?.meta.notification, StoredNotification)).toBe(
      true
    );
    expect(writes[0]?.meta.channel).toBe("database");
  });

  test("inserts into the notifications table through a database handle", async () => {
    const inserted: Array<{ table: string; values: unknown }> = [];
    const handle = {
      kysely: {
        insertInto: (table: string) => ({
          values: (values: unknown) => ({
            execute: async () => {
              inserted.push({ table, values });
            },
          }),
        }),
      },
    } as unknown as DatabaseHandle;
    setNotificationDeliveryContext({ database: handle });
    await notify({ id: "u1" }, StoredNotification, { title: "Hello" });
    expect(inserted).toEqual([
      {
        table: NOTIFICATIONS_TABLE,
        values: { title: "Hello", userId: "u1" },
      },
    ]);
  });

  test("throws a typed error when no database is available", async () => {
    const failure = await notify({ id: "u1" }, StoredNotification, {
      title: "Hello",
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(NotificationDeliveryError);
    const typed = failure as NotificationDeliveryError;
    expect(typed.channel).toBe("database");
    expect(typed.reason).toBe("missing-context");
  });

  test("propagates writer failures", async () => {
    setNotificationDeliveryContext({
      database: () => {
        throw new Error("disk full");
      },
    });
    const failure = await notify({ id: "u1" }, StoredNotification, {
      title: "Hello",
    }).catch((error: unknown) => error);
    expect((failure as Error).message).toBe("disk full");
  });
});
