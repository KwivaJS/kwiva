// Versioning: old envelopes are upcast before handlers see them; unknown or
// future versions fail closed.

import { describe, expect, test } from "bun:test";

import { KwivaError } from "@kwivajs/core";

import { defineEvent } from "./define-event";
import { createEventEnvelope } from "./envelope";

describe("event versioning", () => {
  test("upcasts an old envelope to the current version", async () => {
    const OrderPlaced = defineEvent<{ id: string; currency: string }>({
      name: "order.placed",
      version: 2,
      upcast: {
        1: (payload) => ({
          ...(payload as { id: string }),
          currency: "USD",
        }),
      },
    });
    const seen: Array<{ currency: string; version: number }> = [];
    OrderPlaced.on("probe", (data, envelope) => {
      seen.push({ currency: data.currency, version: envelope?.version ?? 0 });
    });

    const v1 = createEventEnvelope(
      { name: "order.placed", version: 1 },
      { id: "o1" }
    );
    await OrderPlaced.emit({ id: "o1" } as never, v1 as never);

    expect(seen).toEqual([{ currency: "USD", version: 2 }]);
  });

  test("fails closed on a newer-than-supported version", async () => {
    const OrderPlaced = defineEvent<{ id: string }>({
      name: "order.placed",
      version: 1,
    });
    const v2 = createEventEnvelope(
      { name: "order.placed", version: 2 },
      { id: "o1" }
    );
    await expect(OrderPlaced.emit({ id: "o1" }, v2)).rejects.toBeInstanceOf(
      KwivaError
    );
  });

  test("fails closed when an upcaster is missing", async () => {
    const OrderPlaced = defineEvent<{ id: string }>({
      name: "order.placed",
      version: 3,
      upcast: { 1: (payload) => payload },
    });
    const v1 = createEventEnvelope(
      { name: "order.placed", version: 1 },
      { id: "o1" }
    );
    await expect(OrderPlaced.emit({ id: "o1" }, v1)).rejects.toBeInstanceOf(
      KwivaError
    );
  });
});
