// SQL event outbox/inbox against an in-memory PGLite: transactional append,
// relay state, and consumer dedupe.

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";

import { createEventEnvelope } from "@kwivajs/events";
import type { EventOutboxRecord } from "@kwivajs/events";
import { sql } from "kysely";

import {
  createEventInboxStore,
  createEventOutboxStore,
  ensureEventOutboxTables,
} from "../../async";
import { getDb, transaction } from "../../runtime";
import { setupTestDb, teardownTestDb } from "../helpers";

function record(id: string, now = 0): EventOutboxRecord {
  const envelope = createEventEnvelope({ name: "order.placed", id }, { id });
  return {
    id: envelope.id,
    envelope,
    attempts: 0,
    availableAt: now,
    createdAt: now,
  };
}

beforeAll(async () => {
  await setupTestDb([]);
  await ensureEventOutboxTables();
});
beforeEach(async () => {
  await sql`TRUNCATE kwiva_event_outbox, kwiva_event_inbox`.execute(getDb());
});
afterAll(teardownTestDb);

describe("SQL event outbox", () => {
  test("rows commit and roll back with the business transaction", async () => {
    const store = createEventOutboxStore();
    await transaction(async () => {
      await store.append(record("committed"));
    });
    expect((await store.pending(10, 0)).map((row) => row.id)).toEqual([
      "committed",
    ]);

    await transaction(async () => {
      await store.append(record("rolled-back"));
      throw new Error("rollback");
    }).catch(() => undefined);

    expect((await store.pending(10, 0)).map((row) => row.id)).toEqual([
      "committed",
    ]);
  });

  test("tracks delivered, retry visibility and dead rows", async () => {
    const store = createEventOutboxStore();
    await store.append(record("a"));
    await store.append(record("b"));
    await store.markDelivered("a");
    await store.markRetry("b", 1, 500, "boom");

    expect(await store.pending(10, 100)).toEqual([]);
    const retried = await store.pending(10, 500);
    expect(retried.map((row) => row.id)).toEqual(["b"]);
    expect(retried[0]?.attempts).toBe(1);
    expect(retried[0]?.lastError).toBe("boom");

    await store.markDead("b", "gave up");
    expect(await store.size()).toBe(0);
  });
});

describe("SQL event inbox", () => {
  test("dedupes per consumer and allows retry after failure", async () => {
    const inbox = createEventInboxStore();
    expect(await inbox.begin("mail", "e1")).toBe(true);
    expect(await inbox.begin("mail", "e1")).toBe(false);
    await inbox.complete("mail", "e1");
    expect(await inbox.status("mail", "e1")).toBe("processed");
    expect(await inbox.begin("mail", "e1")).toBe(false);

    expect(await inbox.begin("mail", "e2")).toBe(true);
    await inbox.fail("mail", "e2", "boom");
    expect(await inbox.status("mail", "e2")).toBe("failed");
    expect(await inbox.begin("mail", "e2")).toBe(true);
  });
});
