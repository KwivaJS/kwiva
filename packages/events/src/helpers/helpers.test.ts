// Explicit helpers route through the installed internal bus.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { disposeEventBus, installEventBus } from "../bus/install";
import { resetEventsConfig } from "../config";
import { defineEvent } from "../event/define-event";
import {
  defer,
  emit,
  emitIf,
  emitUnless,
  eventBus,
  eventList,
  listen,
  listenPattern,
} from "./helpers";

beforeEach(() => {
  resetEventsConfig();
  installEventBus();
});

afterEach(() => {
  disposeEventBus();
});

describe("event helpers", () => {
  test("emit and conditional emit publish through the bus", async () => {
    const Created = defineEvent<{ id: string }>({ name: "created" });
    const seen: string[] = [];
    listen(Created, (data) => seen.push(data.id));
    eventBus().register(Created);
    await emit(Created, { id: "1" });
    await emitIf(false, Created, { id: "2" });
    await emitUnless(true, Created, { id: "3" });
    await emitIf(true, Created, { id: "4" });
    expect(seen).toEqual(["1", "4"]);
    expect(eventList().map((entry) => entry.name)).toEqual(["created"]);
  });

  test("listenPattern matches catalog names", async () => {
    const Created = defineEvent<{ id: string }>();
    const bus = eventBus();
    bus.register(Created, "todo.created");
    const seen: string[] = [];
    listenPattern("todo.*", (name) => seen.push(name));
    await emit(Created, { id: "1" });
    expect(seen).toEqual(["todo.created"]);
  });

  test("defer buffers emissions until the callback succeeds", async () => {
    const Created = defineEvent<{ id: string }>();
    const seen: string[] = [];
    listen(Created, (data) => seen.push(data.id));
    eventBus().register(Created, "created");
    await defer(async () => {
      await emit(Created, { id: "1" });
      expect(seen).toEqual([]);
    });
    expect(seen).toEqual(["1"]);
  });
});
