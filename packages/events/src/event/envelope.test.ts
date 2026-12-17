// Envelope tests: identity, version/kind/source, captured metadata and how it
// reaches direct handlers, pattern listeners and queued-listener drivers.

import { describe, expect, test } from "bun:test";

import {
  createAppContext,
  createLogger,
  runWithAuth,
  runWithRequest,
  runWithTenant,
} from "@kwivajs/core";

import { createEventBus } from "../bus";
import { defineEvent } from "./define-event";
import type { EventEnvelope } from "./envelope";
import { defineListener } from "../listener/define-listener";
import {
  setListenerQueueDriver,
  type QueuedListenerJob,
} from "../listener/queue-driver";

const TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";

function appContext() {
  return createAppContext({}, {}, {}, {}, {}, createLogger());
}

describe("event envelope", () => {
  test("carries identity, version, kind and source to handlers", async () => {
    const Created = defineEvent<{ id: string }>({
      name: "created",
      version: 3,
      kind: "integration",
      source: "audit",
    });
    const bus = createEventBus();
    bus.register(Created, "created");
    const received: Array<EventEnvelope<{ id: string }>> = [];
    Created.on("probe", (_data, envelope) => {
      if (envelope !== undefined) received.push(envelope);
    });

    await bus.emit(Created, { id: "a" });
    await bus.emit(Created, { id: "b" });

    expect(received).toHaveLength(2);
    expect(received[0]?.name).toBe("created");
    expect(received[0]?.version).toBe(3);
    expect(received[0]?.kind).toBe("integration");
    expect(received[0]?.source).toBe("audit");
    expect(received[0]?.payload).toEqual({ id: "a" });
    expect(received[0]?.id).not.toBe(received[1]?.id);
    expect(Number.isNaN(Date.parse(received[0]?.occurredAt ?? ""))).toBe(false);
    bus.dispose();
  });

  test("captures tenant, actor, request and trace metadata", async () => {
    const Created = defineEvent<{ id: string }>({ name: "created.meta" });
    const bus = createEventBus();
    bus.register(Created, "created.meta");
    const received: Array<EventEnvelope<{ id: string }>> = [];
    Created.on("probe", (_data, envelope) => {
      if (envelope !== undefined) received.push(envelope);
    });
    const request = new Request("http://localhost/", {
      headers: {
        "x-request-id": "req-1",
        traceparent: `00-${TRACE_ID}-00f067aa0ba902b7-01`,
      },
    });

    await runWithTenant({ tenantId: "acme" }, () =>
      runWithAuth({ user: { id: "user-1" } }, () =>
        runWithRequest(request, () => bus.emit(Created, { id: "c" }))
      )
    );

    expect(received[0]?.metadata).toEqual({
      tenantId: "acme",
      actor: { id: "user-1", type: "user" },
      correlationId: "req-1",
      requestId: "req-1",
      traceId: TRACE_ID,
    });
    bus.dispose();
  });

  test("reaches pattern listeners as the third argument", async () => {
    const Created = defineEvent<{ id: string }>({ name: "created.pattern" });
    const bus = createEventBus();
    bus.register(Created, "created.pattern");
    const seen: Array<EventEnvelope | undefined> = [];
    bus.onPattern("created.*", (_name, _payload, envelope) => {
      seen.push(envelope);
    });

    await bus.emit(Created, { id: "p" });

    expect(seen).toHaveLength(1);
    expect(seen[0]?.name).toBe("created.pattern");
    bus.dispose();
  });

  test("reaches a queued-listener driver", async () => {
    const Queued = defineEvent<{ id: string }>({ name: "queued.event" });
    const bus = createEventBus();
    bus.register(Queued, "queued.event");
    const Listener = defineListener({
      on: Queued,
      queue: { tries: 2 },
      handle: () => undefined,
    });
    Listener.attach(bus, { ctx: appContext(), name: "QueuedListener" });

    const jobs: QueuedListenerJob[] = [];
    setListenerQueueDriver((job) => {
      jobs.push(job);
    });
    try {
      await bus.emit(Queued, { id: "q" });
    } finally {
      setListenerQueueDriver(undefined);
    }

    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.envelope?.name).toBe("queued.event");
    expect(jobs[0]?.envelope?.payload).toEqual({ id: "q" });
    bus.dispose();
  });
});
