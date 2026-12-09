// Bus installation tests — mounted listener handles are retained and released
// on dispose, so re-installing the bus cannot leave old listeners attached.

import { afterEach, describe, expect, test } from "bun:test";

import { createAppContext, createLogger, type UnitRegistry } from "@kwiva/core";

import { resetEventsConfig } from "../config";
import { defineEvent } from "../event/define-event";
import { defineListener } from "../listener/define-listener";
import { disposeEventBus, installEventBus, mountEventUnits } from "./install";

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
