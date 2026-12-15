// Listener idempotency: envelope-id dedupe through the event inbox.

import { describe, expect, test } from "bun:test";

import { createAppContext, createLogger } from "@kwiva/core";

import { createEventBus } from "../bus";
import { defineEvent } from "../event/define-event";
import { createEventEnvelope } from "../event/envelope";
import { resetEventInboxStore } from "../outbox/inbox-runtime";
import { defineListener, type KwivaListener } from "./define-listener";

function mount<T extends Record<string, unknown>>(
  unit: KwivaListener<T>
): void {
  unit.attach(createEventBus(), {
    ctx: createAppContext({}, {}, {}, {}, {}, createLogger()),
    name: "IdempotentListener",
  });
}

describe("listener idempotency", () => {
  test("processes a duplicate envelope once", async () => {
    resetEventInboxStore();
    const Handled = defineEvent<{ id: string }>({ name: "handled.once" });
    let calls = 0;
    mount(
      defineListener({
        on: Handled,
        idempotency: "event",
        handle: () => {
          calls += 1;
        },
      })
    );
    const envelope = createEventEnvelope(
      { name: "handled.once" },
      { id: "1" }
    );
    await Handled.emit({ id: "1" }, envelope);
    await Handled.emit({ id: "1" }, envelope);
    expect(calls).toBe(1);
  });

  test("a failed delivery can be retried with the same envelope", async () => {
    resetEventInboxStore();
    const Handled = defineEvent<{ id: string }>({ name: "handled.retry" });
    let calls = 0;
    mount(
      defineListener({
        on: Handled,
        idempotency: "event",
        handle: () => {
          calls += 1;
          if (calls === 1) throw new Error("boom");
        },
      })
    );
    const envelope = createEventEnvelope(
      { name: "handled.retry" },
      { id: "2" }
    );
    await expect(
      Handled.emit({ id: "2" }, envelope)
    ).rejects.toThrow("Event listener failed");
    await Handled.emit({ id: "2" }, envelope);
    expect(calls).toBe(2);
  });

  test("direct emissions without an envelope are not deduplicated", async () => {
    resetEventInboxStore();
    const Handled = defineEvent<{ id: string }>({ name: "handled.direct" });
    let calls = 0;
    mount(
      defineListener({
        on: Handled,
        idempotency: "event",
        handle: () => {
          calls += 1;
        },
      })
    );
    await Handled.emit({ id: "3" });
    await Handled.emit({ id: "3" });
    expect(calls).toBe(2);
  });
});
