// createEventBus unit tests — catalog, subscriptions, middleware, delegation,
// disposal, and delivery drivers.

import { afterEach, describe, expect, test } from "bun:test";

import {
  flushTransactionCommit,
  flushTransactionRollback,
  KwivaError,
  runInTransaction,
  runWithAfterResponse,
} from "@kwivajs/core";

import { resetEventsConfig, setEventsConfig } from "../config";
import { defineEvent } from "../event/define-event";
import { createEventBus } from "./define-event-bus";
import { setTransactionHook } from "./transaction";

type Payload = { id: string };

afterEach(() => resetEventsConfig());

describe("createEventBus catalog", () => {
  test("registers by name or identity and introspects with list()", () => {
    const Created = defineEvent<Payload>();
    const Updated = defineEvent<Payload>();
    const bus = createEventBus();

    expect(bus.register(Created, "created")).toBe("created");
    expect(bus.register("updated", Updated)).toBe("updated");
    expect(bus.register(Created, "duplicate")).toBe("created");

    const listed = bus.list();
    expect(listed.map((entry) => entry.name)).toEqual(["created", "updated"]);
    expect((listed[0]?.event as unknown) === Created).toBe(true);
    expect((listed[1]?.event as unknown) === Updated).toBe(true);

    const Other = defineEvent<Payload>();
    expect(() => bus.register(Other, "created")).toThrow(KwivaError);
    // Identity wins over a later name: no second catalog entry.
    expect(bus.register(Created, "renamed")).toBe("created");
    bus.dispose();
    bus.dispose();
  });

  test("emitting an unregistered event auto-registers it by identity", async () => {
    const Created = defineEvent<Payload>();
    const bus = createEventBus();
    await bus.emit(Created, { id: "1" });
    expect(bus.list()).toHaveLength(1);
    expect((bus.list()[0]?.event as unknown) === Created).toBe(true);
  });

  test("emitting an unknown name fails with a typed error", async () => {
    const bus = createEventBus();
    const error = await bus
      .emit("missing", { id: "1" })
      .catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(KwivaError);
    expect((error as KwivaError).code).toBe("NOT_FOUND");
  });
});

describe("createEventBus subscriptions", () => {
  test("on() subscribes by name or identity and returns an unsubscribe", async () => {
    const Created = defineEvent<Payload>();
    const bus = createEventBus();
    bus.register(Created, "created");
    const seen: string[] = [];
    const offByIdentity = bus.on(Created, (p: Payload) => {
      seen.push(`identity:${p.id}`);
    });
    const offByName = bus.on("created", (p: Payload) => {
      seen.push(`name:${p.id}`);
    });

    await bus.emit("created", { id: "1" });
    expect(seen.sort()).toEqual(["identity:1", "name:1"]);

    offByIdentity();
    offByName();
    offByIdentity();
    await bus.emit(Created, { id: "2" });
    expect(seen.sort()).toEqual(["identity:1", "name:1"]);
    bus.dispose();
  });
});

describe("createEventBus middleware", () => {
  test("middleware runs in order, intercepts the envelope, and delegates", async () => {
    const Created = defineEvent<Payload>();
    const bus = createEventBus();
    const order: string[] = [];
    bus.register(Created, "created");
    bus.use(async (envelope, next) => {
      order.push(`first:${envelope.payload.id}`);
      await next({ ...envelope, payload: { id: "transformed" } });
      order.push("first:after");
    });
    bus.use(async (envelope, next) => {
      order.push(`second:${envelope.name}`);
      await next(envelope);
      order.push("second:after");
    });
    const seen: string[] = [];
    bus.on(Created, (p: Payload) => {
      seen.push(p.id);
    });

    await bus.emit(Created, { id: "original" });
    expect(seen).toEqual(["transformed"]);
    expect(order).toEqual([
      "first:original",
      "second:created",
      "second:after",
      "first:after",
    ]);

    const removeFirst = bus.use(() => undefined);
    expect(bus.list()).toHaveLength(1);
    removeFirst();
    bus.dispose();
  });

  test("middleware can short-circuit delivery without calling next", async () => {
    const Created = defineEvent<Payload>();
    let handled = 0;
    const bus = createEventBus({
      middleware: [
        () => {
          handled += 1;
        },
      ],
    });
    bus.on(Created, () => {
      handled += 100;
    });
    await bus.emit(Created, { id: "1" });
    expect(handled).toBe(1);
    bus.dispose();
  });
});

describe("createEventBus delegation", () => {
  test("keeps direct listeners, broadcast metadata, and emitUntil intact", async () => {
    const Created = defineEvent<Payload>({
      broadcast: (p) => `chat.${p.id}`,
    });
    const bus = createEventBus();
    const seen: string[] = [];
    Created.on("direct", (p: Payload) => {
      seen.push(`direct:${p.id}`);
    });
    bus.on(Created, (p: Payload) => {
      seen.push(`bus:${p.id}`);
    });

    await bus.emit(Created, { id: "x" });
    expect(seen.sort()).toEqual(["bus:x", "direct:x"]);
    expect(Created.channelFor({ id: "x" })).toBe("chat.x");
    expect(await Created.emitUntil({ id: "y" })).toBeUndefined();
    bus.dispose();
  });

  test("preserves queued-event deferral when the bus driver is sync", async () => {
    const Queued = defineEvent<Payload>({ queued: true });
    const bus = createEventBus();
    const seen: string[] = [];
    Queued.on("queued", (p: Payload) => {
      seen.push(p.id);
    });
    await runWithAfterResponse(async () => {
      await bus.emit(Queued, { id: "q" });
      expect(seen).toEqual([]);
    });
    expect(seen).toEqual(["q"]);
    bus.dispose();
  });
});

describe("createEventBus driver", () => {
  test("sync is the default and awaits delivery", async () => {
    const Created = defineEvent<Payload>();
    const bus = createEventBus();
    expect(bus.driver).toBe("sync");
    let handled = false;
    bus.on(Created, async () => {
      await Promise.resolve();
      handled = true;
    });
    await bus.emit(Created, { id: "1" });
    expect(handled).toBe(true);
    bus.dispose();
  });

  test("afterResponse defers middleware and delivery until the scope drains", async () => {
    const Created = defineEvent<Payload>();
    const bus = createEventBus({ driver: "afterResponse" });
    const order: string[] = [];
    bus.use((envelope, next) => {
      order.push(`middleware:${envelope.payload.id}`);
      return next(envelope);
    });
    bus.on(Created, (p: Payload) => {
      order.push(`handler:${p.id}`);
    });

    await runWithAfterResponse(async () => {
      await bus.emit(Created, { id: "1" });
      expect(order).toEqual([]);
    });
    expect(order).toEqual(["middleware:1", "handler:1"]);
    bus.dispose();
  });

  test("reads EventsConfig.driver, including the queued alias", () => {
    setEventsConfig({ driver: "queued" });
    expect(createEventBus().driver).toBe("afterResponse");
    setEventsConfig({ driver: "afterResponse" });
    expect(createEventBus().driver).toBe("afterResponse");
    setEventsConfig({ driver: "sync" });
    expect(createEventBus().driver).toBe("sync");
    expect(createEventBus({ driver: "afterResponse" }).driver).toBe(
      "afterResponse"
    );
  });
});

describe("createEventBus disposal", () => {
  test("detaches bus subscriptions, clears the catalog, and rejects reuse", async () => {
    const Created = defineEvent<Payload>();
    const bus = createEventBus();
    bus.register(Created, "created");
    const seen: string[] = [];
    bus.on(Created, (p: Payload) => {
      seen.push(`bus:${p.id}`);
    });
    Created.on("direct", (p: Payload) => {
      seen.push(`direct:${p.id}`);
    });

    bus.dispose();
    bus.dispose();
    expect(bus.list()).toEqual([]);
    await Created.emit({ id: "1" });
    expect(seen).toEqual(["direct:1"]);
    expect(() => bus.on(Created, () => undefined)).toThrow(/disposed/);
    await expect(bus.emit(Created, { id: "2" })).rejects.toThrow(/disposed/);
  });
});

describe("createEventBus wildcard listeners", () => {
  test("onPattern matches catalog names and detaches cleanly", async () => {
    const Created = defineEvent<Payload>();
    const bus = createEventBus();
    bus.register(Created, "todo.created");
    const seen: string[] = [];
    const off = bus.onPattern("todo.*", (name, payload) => {
      seen.push(`${name}:${(payload as Payload).id}`);
    });
    await bus.emit(Created, { id: "1" });
    expect(seen).toEqual(["todo.created:1"]);
    off();
    await bus.emit(Created, { id: "2" });
    expect(seen).toEqual(["todo.created:1"]);
    bus.dispose();
  });

  test("a failing pattern handler neither aborts the emission nor skips subscribers", async () => {
    const Created = defineEvent<Payload>();
    const bus = createEventBus();
    bus.register(Created, "created");
    bus.onPattern("created", () => {
      throw new Error("pattern boom");
    });
    const seen: string[] = [];
    Created.on("direct", (p: Payload) => seen.push(p.id));

    await bus.emit(Created, { id: "1" });
    expect(seen).toEqual(["1"]);
    bus.dispose();
  });
});

describe("createEventBus defer", () => {
  test("buffers emissions until the callback succeeds", async () => {
    const Created = defineEvent<Payload>();
    const bus = createEventBus();
    bus.register(Created, "created");
    const seen: string[] = [];
    Created.on("direct", (p: Payload) => seen.push(p.id));
    await bus.defer(async () => {
      await bus.emit(Created, { id: "1" });
      expect(seen).toEqual([]);
    });
    expect(seen).toEqual(["1"]);
    bus.dispose();
  });

  test("discards buffered emissions when the callback throws", async () => {
    const Created = defineEvent<Payload>();
    const bus = createEventBus();
    bus.register(Created, "created");
    const seen: string[] = [];
    Created.on("direct", (p: Payload) => seen.push(p.id));
    await expect(
      bus.defer(async () => {
        await bus.emit(Created, { id: "1" });
        throw new Error("abort");
      })
    ).rejects.toThrow("abort");
    expect(seen).toEqual([]);
    bus.dispose();
  });
});

describe("createEventBus after-commit", () => {
  test("delivers immediately when no transaction hook is installed", async () => {
    setTransactionHook(undefined);
    const Created = defineEvent<Payload>({ afterCommit: true });
    const bus = createEventBus();
    const seen: string[] = [];
    Created.on("direct", (p: Payload) => seen.push(p.id));
    await bus.emit(Created, { id: "now" });
    expect(seen).toEqual(["now"]);
    bus.dispose();
  });

  test("holds delivery until the injected transaction hook fires", async () => {
    const Created = defineEvent<Payload>({ afterCommit: true });
    const bus = createEventBus();
    bus.register(Created, "created");
    const seen: string[] = [];
    Created.on("direct", (p: Payload) => seen.push(p.id));
    const callbacks: Array<() => void | Promise<void>> = [];
    setTransactionHook((callback) => {
      callbacks.push(callback);
    });
    try {
      await bus.emit(Created, { id: "1" });
      expect(seen).toEqual([]);
      for (const callback of callbacks) await callback();
      expect(seen).toEqual(["1"]);
    } finally {
      setTransactionHook(undefined);
      bus.dispose();
    }
  });

  test("a bus-local hook wins over the default and can be restored", async () => {
    const Created = defineEvent<Payload>({ afterCommit: true });
    const bus = createEventBus();
    const seen: string[] = [];
    Created.on("direct", (p: Payload) => seen.push(p.id));
    const globalCallbacks: Array<() => void | Promise<void>> = [];
    const localCallbacks: Array<() => void | Promise<void>> = [];
    setTransactionHook((callback) => {
      globalCallbacks.push(callback);
    });
    const restore = bus.installTransactionHook((callback) => {
      localCallbacks.push(callback);
    });
    try {
      expect(bus.transactionHook).toBeDefined();
      await bus.emit(Created, { id: "1" });
      expect(globalCallbacks).toHaveLength(0);
      expect(localCallbacks).toHaveLength(1);
      await localCallbacks[0]?.();
      expect(seen).toEqual(["1"]);

      restore();
      expect(bus.transactionHook).toBeUndefined();
      await bus.emit(Created, { id: "2" });
      expect(globalCallbacks).toHaveLength(1);
      await globalCallbacks[0]?.();
      expect(seen).toEqual(["1", "2"]);
    } finally {
      setTransactionHook(undefined);
      bus.dispose();
    }
  });
});

describe("createEventBus transaction scope", () => {
  test("defers to core commit and drops on rollback without a hook", async () => {
    setTransactionHook(undefined);
    const Created = defineEvent<Payload>({ afterCommit: true });
    const bus = createEventBus();
    const seen: string[] = [];
    Created.on("direct", (p: Payload) => seen.push(p.id));

    await runInTransaction("tx-commit", async () => {
      await bus.emit(Created, { id: "commit" });
      expect(seen).toEqual([]);
      await flushTransactionCommit();
    });
    expect(seen).toEqual(["commit"]);

    await runInTransaction("tx-rollback", async () => {
      await bus.emit(Created, { id: "rollback" });
      expect(seen).toEqual(["commit"]);
      await flushTransactionRollback();
    });
    expect(seen).toEqual(["commit"]);
    bus.dispose();
  });
});

describe("createEventBus validation ordering", () => {
  test("pattern listeners never see an invalid payload", async () => {
    const seen: string[] = [];
    const Created = defineEvent<Payload>({
      schema: {
        "~standard": {
          version: 1,
          vendor: "test",
          validate: (value: unknown) => {
            const record = value as Record<string, unknown>;
            return typeof record["id"] === "string"
              ? { value }
              : { issues: [{ message: "id required", path: ["id"] }] };
          },
        },
      },
    });
    const bus = createEventBus();
    bus.register(Created, "created");
    bus.onPattern("created", (name, payload) => {
      seen.push(`${name}:${String((payload as Payload).id)}`);
    });

    await expect(bus.emit(Created, { id: 42 as never })).rejects.toBeInstanceOf(
      KwivaError
    );
    expect(seen).toEqual([]);
    await bus.emit(Created, { id: "ok" });
    expect(seen).toEqual(["created:ok"]);
    bus.dispose();
  });
});

describe("createEventBus per-event middleware", () => {
  test("runs event middleware after bus middleware", async () => {
    const order: string[] = [];
    const Created = defineEvent<Payload>({
      middleware: [
        async (envelope, next) => {
          order.push(`event:${envelope.name}`);
          await next(envelope);
        },
      ],
    });
    const bus = createEventBus({
      middleware: [
        async (envelope, next) => {
          order.push("bus");
          await next(envelope);
        },
      ],
    });
    bus.register(Created, "created");
    await bus.emit(Created, { id: "1" });
    expect(order).toEqual(["bus", "event:created"]);
    bus.dispose();
  });
});

describe("createEventBus fakes", () => {
  test("records emissions instead of delivering them", async () => {
    const Created = defineEvent<Payload>();
    const bus = createEventBus();
    bus.register(Created, "created");
    const seen: string[] = [];
    Created.on("direct", (p: Payload) => seen.push(p.id));
    bus.fake();
    await bus.emit(Created, { id: "1" });
    expect(seen).toEqual([]);
    expect(bus.recorded().map((entry) => entry.payload.id)).toEqual(["1"]);
    bus.restore();
    await bus.emit(Created, { id: "2" });
    expect(seen).toEqual(["2"]);
    bus.dispose();
  });

  test("faking one bus does not affect another", async () => {
    const Created = defineEvent<Payload>();
    const Updated = defineEvent<Payload>();
    const first = createEventBus();
    const second = createEventBus();
    const seen: string[] = [];
    first.on(Created, () => {
      seen.push("first");
    });
    second.on(Updated, () => {
      seen.push("second");
    });

    first.fake();
    await first.emit(Created, { id: "1" });
    await second.emit(Updated, { id: "1" });

    expect(first.recorded()).toHaveLength(1);
    expect(second.recorded()).toHaveLength(0);
    expect(seen).toEqual(["second"]);
    first.dispose();
    second.dispose();
  });
});
