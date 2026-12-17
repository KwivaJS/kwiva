// resetBootGlobals — every process-wide singleton a boot may install is
// restored, so a later app (or test) starts from a clean process.

import { describe, expect, test } from "bun:test";
import { getCache, getKv, initCache, initKv } from "@kwivajs/core";
import { getEventBus } from "@kwivajs/events";
import { getDefaultEngine, getOutboxStore } from "@kwivajs/jobs";
import {
  getMailConfig,
  getTransport,
  MemoryTransport,
  setMailConfig,
  setTransport,
} from "@kwivajs/mail";

import { resetBootGlobals } from "./global-resets";

describe("resetBootGlobals", () => {
  test("restores cache, KV, event bus, mail, queue and outbox singletons", async () => {
    const cache = initCache();
    const kv = initKv();
    const bus = getEventBus();
    const engine = getDefaultEngine();
    const outbox = getOutboxStore();
    setMailConfig({ from: "test@example.com" });
    setTransport(new MemoryTransport());

    await resetBootGlobals();

    expect(getCache()).not.toBe(cache);
    expect(getKv()).not.toBe(kv);
    expect(getEventBus()).not.toBe(bus);
    expect(getDefaultEngine()).not.toBe(engine);
    expect(getOutboxStore()).not.toBe(outbox);
    expect(getMailConfig()).toBeUndefined();
    expect(() => getTransport()).toThrow();
  });
});
