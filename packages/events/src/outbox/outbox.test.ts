// Outbox/inbox tests: durable publish, relay success/retry/dead-letter,
// at-least-once on a failed delivery marker, and consumer dedupe.

import { describe, expect, test } from "bun:test";

import { ValidationError } from "@kwivajs/core";

import { defineEvent } from "../event/define-event";
import type { EventOutboxStore } from "./contracts";
import {
  createMemoryEventInboxStore,
  createMemoryEventOutboxStore,
} from "./memory";
import { publish } from "./publish";
import { relayOutbox } from "./relay";

const OrderPlaced = defineEvent<{ id: string }>({
  name: "order.placed",
  version: 2,
  kind: "integration",
});

describe("event outbox", () => {
  test("publish appends an envelope with contract identity", async () => {
    const store = createMemoryEventOutboxStore();
    const envelope = await publish(
      OrderPlaced,
      { id: "1" },
      {
        store,
        now: () => 1_000,
      }
    );
    expect(envelope.name).toBe("order.placed");
    expect(envelope.version).toBe(2);
    expect(envelope.kind).toBe("integration");
    const rows = store.rows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.availableAt).toBe(1_000);
    expect(rows[0]?.attempts).toBe(0);
  });

  test("publish rejects an unnamed event", async () => {
    const Anonymous = defineEvent<{ id: string }>();
    await expect(
      publish(Anonymous, { id: "1" }, { store: createMemoryEventOutboxStore() })
    ).rejects.toBeInstanceOf(ValidationError);
  });

  test("relay delivers due rows and clears them", async () => {
    const store = createMemoryEventOutboxStore();
    await publish(OrderPlaced, { id: "1" }, { store, now: () => 10 });
    const delivered: string[] = [];
    const result = await relayOutbox({
      store,
      now: () => 20,
      deliver: async (envelope) => {
        delivered.push(envelope.id);
      },
    });
    expect(delivered).toHaveLength(1);
    expect(result).toEqual({ delivered: 1, retried: 0, dead: 0 });
    expect(await store.size()).toBe(0);
  });

  test("relay backs off then dead-letters", async () => {
    const store = createMemoryEventOutboxStore();
    await publish(OrderPlaced, { id: "2" }, { store, now: () => 0 });
    const failing = async (): Promise<void> => {
      throw new Error("sink down");
    };
    let clock = 0;
    const first = await relayOutbox({
      store,
      deliver: failing,
      now: () => clock,
      maxAttempts: 2,
      retryDelay: () => 500,
    });
    expect(first.retried).toBe(1);
    expect(store.rows()[0]?.availableAt).toBe(500);
    expect(store.rows()[0]?.lastError).toBe("sink down");

    // Not due yet.
    const early = await relayOutbox({
      store,
      deliver: failing,
      now: () => clock,
    });
    expect(early).toEqual({ delivered: 0, retried: 0, dead: 0 });

    clock = 500;
    const second = await relayOutbox({
      store,
      deliver: failing,
      now: () => clock,
      maxAttempts: 2,
    });
    expect(second.dead).toBe(1);
    expect(await store.size()).toBe(0);
  });

  test("a failed delivery marker re-delivers instead of losing the event", async () => {
    const inner = createMemoryEventOutboxStore();
    let failMark = true;
    const flaky: EventOutboxStore = {
      append: (record) => inner.append(record),
      pending: (limit, now) => inner.pending(limit, now),
      markRetry: (id, attempts, availableAt, error) =>
        inner.markRetry(id, attempts, availableAt, error),
      markDead: (id, error) => inner.markDead(id, error),
      size: () => inner.size(),
      markDelivered: async (id) => {
        if (failMark) {
          failMark = false;
          throw new Error("database unavailable");
        }
        await inner.markDelivered(id);
      },
    };
    await publish(OrderPlaced, { id: "3" }, { store: flaky, now: () => 0 });
    const delivered: string[] = [];
    const deliver = async (envelope: { id: string }): Promise<void> => {
      delivered.push(envelope.id);
    };
    await relayOutbox({
      store: flaky,
      deliver,
      now: () => 1,
      retryDelay: () => 0,
    });
    await relayOutbox({ store: flaky, deliver, now: () => 1 });
    expect(delivered).toHaveLength(2);
    expect(await inner.size()).toBe(0);
  });
});

describe("event inbox", () => {
  test("dedupes per consumer and allows retry after failure", async () => {
    const inbox = createMemoryEventInboxStore();
    expect(await inbox.begin("mail", "e1")).toBe(true);
    expect(await inbox.begin("mail", "e1")).toBe(false);
    await inbox.complete("mail", "e1");
    expect(await inbox.status("mail", "e1")).toBe("processed");
    expect(await inbox.begin("mail", "e1")).toBe(false);
    // A different consumer has its own processing state.
    expect(await inbox.begin("webhook", "e1")).toBe(true);
    await inbox.fail("webhook", "e1", "boom");
    expect(await inbox.status("webhook", "e1")).toBe("failed");
    expect(await inbox.begin("webhook", "e1")).toBe(true);
  });
});
