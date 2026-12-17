// Lifecycle state machine: enforced transitions, boot phases, failure
// disposal, idempotent close.

import { describe, expect, test } from "bun:test";

import { createLifecycle, LifecycleError } from "./lifecycle";

describe("lifecycle", () => {
  test("walks the full state chain", async () => {
    const lifecycle = createLifecycle();
    expect(lifecycle.state).toBe("Defined");
    lifecycle.create();
    expect(lifecycle.state).toBe("Created");
    await lifecycle.boot();
    expect(lifecycle.state).toBe("Ready");
    lifecycle.listen();
    expect(lifecycle.state).toBe("Listening");
    const report = await lifecycle.close();
    expect(report.state).toBe("Closed");
    expect(report.errors).toEqual([]);
    expect(lifecycle.state).toBe("Closed");
  });

  test("enforces transitions", async () => {
    const lifecycle = createLifecycle();
    expect(() => lifecycle.listen()).toThrow(LifecycleError);
    await expect(lifecycle.boot()).rejects.toThrow(LifecycleError);

    lifecycle.create();
    expect(() => lifecycle.create()).toThrow(LifecycleError);
    await lifecycle.boot();
    await expect(lifecycle.boot()).rejects.toThrow(LifecycleError);
  });

  test("runs boot phases in order and disposes their resources in reverse", async () => {
    const events: string[] = [];
    const lifecycle = createLifecycle({
      phases: [
        {
          name: "config",
          run: () => {
            events.push("config");
          },
        },
        {
          name: "database",
          run: () => {
            events.push("database");
            return () => {
              events.push("dispose:database");
            };
          },
        },
        {
          name: "routes",
          run: async () => {
            events.push("routes");
            return async () => {
              events.push("dispose:routes");
            };
          },
        },
      ],
      disposers: [
        () => {
          events.push("dispose:initial");
        },
      ],
    });
    lifecycle.create();
    await lifecycle.boot();
    expect(events).toEqual(["config", "database", "routes"]);

    await lifecycle.close();
    expect(events).toEqual([
      "config",
      "database",
      "routes",
      "dispose:routes",
      "dispose:database",
      "dispose:initial",
    ]);
  });

  test("boot failure lands in Failed and disposes created resources", async () => {
    const events: string[] = [];
    const boom = new Error("phase exploded");
    const lifecycle = createLifecycle({
      phases: [
        {
          name: "database",
          run: () => {
            events.push("database");
            return () => {
              events.push("dispose:database");
            };
          },
        },
        {
          name: "broken",
          run: () => {
            events.push("broken");
            throw boom;
          },
        },
        {
          name: "never",
          run: () => {
            events.push("never");
          },
        },
      ],
    });
    lifecycle.create();

    await expect(lifecycle.boot()).rejects.toBe(boom);
    expect(lifecycle.state).toBe("Failed");
    expect(events).toEqual(["database", "broken", "dispose:database"]);

    const report = await lifecycle.close();
    expect(report.state).toBe("Closed");
  });

  test("close is idempotent and disposes once", async () => {
    const lifecycle = createLifecycle();
    let disposals = 0;
    lifecycle.onDispose(() => {
      disposals += 1;
    });
    const first = await lifecycle.close();
    const second = await lifecycle.close();
    expect(first).toBe(second);
    expect(disposals).toBe(1);
  });

  test("concurrent close calls share one shutdown", async () => {
    const lifecycle = createLifecycle();
    let disposals = 0;
    lifecycle.onDispose(async () => {
      await Promise.resolve();
      disposals += 1;
    });
    const [a, b] = await Promise.all([lifecycle.close(), lifecycle.close()]);
    expect(a).toBe(b);
    expect(disposals).toBe(1);
  });

  test("close from Defined is allowed", async () => {
    const lifecycle = createLifecycle();
    const report = await lifecycle.close();
    expect(report.state).toBe("Closed");
  });

  test("close aggregates disposal errors without throwing", async () => {
    const lifecycle = createLifecycle();
    lifecycle.onDispose(() => {
      throw new Error("first");
    });
    lifecycle.onDispose(() => {
      throw new Error("second");
    });
    const report = await lifecycle.close();
    expect(report.state).toBe("Closed");
    expect(report.errors.map((error) => (error as Error).message)).toEqual([
      "second",
      "first",
    ]);
  });

  test("cannot register a disposer after close starts", async () => {
    const lifecycle = createLifecycle();
    await lifecycle.close();
    expect(() => lifecycle.onDispose(() => {})).toThrow(LifecycleError);
  });
});
