// Bus installation tests — mounted listener handles are retained and released
// on dispose, so re-installing the bus cannot leave old listeners attached.

import { afterEach, describe, expect, test } from "bun:test";

import {
  createAppContext,
  createLogger,
  type UnitRegistry,
} from "@kwivajs/core";

import { resetEventsConfig } from "../config";
import { defineEvent } from "../event/define-event";
import { emit } from "../helpers/helpers";
import { defineListener } from "../listener/define-listener";
import {
  createEventsRuntime,
  disposeEventBus,
  installEventBus,
  mountEventUnits,
} from "./install";

function emptyRegistry(): UnitRegistry {
  return {
    models: [],
    services: [],
    policies: [],
    jobs: [],
    events: [],
    listeners: [],
    tasks: [],
    workflows: [],
    commands: [],
    controllers: [],
    middleware: [],
    pages: [],
    panel: [],
    health: [],
    notifications: [],
  };
}

afterEach(() => {
  disposeEventBus();
  resetEventsConfig();
});

describe("mountEventUnits", () => {
  test("dispose detaches the handles returned by attach", async () => {
    const Created = defineEvent<{ id: string }>();
    const received: string[] = [];
    const listener = defineListener({
      on: Created,
      handle: (data) => {
        received.push(data.id);
      },
    });
    const registry = emptyRegistry();
    registry.events.push({
      name: "Created",
      source: "app/events/created.ts",
      unit: Created,
    });
    registry.listeners.push({
      name: "NotifyListener",
      source: "app/listeners/notify.ts",
      unit: listener,
    });

    installEventBus();
    await mountEventUnits(
      registry,
      createAppContext({}, {}, {}, {}, {}, createLogger()),
      process.cwd()
    );

    await Created.emit({ id: "1" });
    expect(received).toEqual(["1"]);

    disposeEventBus();
    await Created.emit({ id: "2" });
    expect(received).toEqual(["1"]);
  });
});

describe("createEventsRuntime", () => {
  test("keeps buses isolated and restores the ambient bus on dispose", async () => {
    const Created = defineEvent<{ id: string }>();
    const first = createEventsRuntime();
    const second = createEventsRuntime();
    first.bus.register(Created, "created");
    second.bus.register(Created, "created");
    first.bus.fake();
    second.bus.fake();
    first.install();
    try {
      await emit(Created, { id: "1" });
      expect(first.bus.recorded().map((entry) => entry.payload["id"])).toEqual([
        "1",
      ]);
      expect(second.bus.recorded()).toEqual([]);

      second.install();
      await emit(Created, { id: "2" });
      expect(first.bus.recorded()).toHaveLength(1);
      expect(second.bus.recorded().map((entry) => entry.payload["id"])).toEqual(
        ["2"]
      );
    } finally {
      second.dispose();
      first.dispose();
    }
    expect(first.bus.list()).toEqual([]);
  });

  test("two runtimes do not share catalog entries", () => {
    const first = createEventsRuntime();
    const second = createEventsRuntime();
    const A = defineEvent<{ id: string }>();
    const B = defineEvent<{ id: string }>();
    first.bus.register(A, "same");
    second.bus.register(B, "same");
    expect((first.bus.list()[0]?.event as unknown) === A).toBe(true);
    expect((second.bus.list()[0]?.event as unknown) === B).toBe(true);
    first.dispose();
    second.dispose();
  });
});
