import { beforeEach, describe, expect, test } from "bun:test";

import { getStorage, initStorage, resetStorage, storage } from "./storage";
import { StorageError } from "./errors";

describe("Storage facade", () => {
  beforeEach(() => resetStorage());

  test("initStorage configures the shared singleton", async () => {
    const configured = initStorage({
      default: "memory",
      disks: { memory: { driver: "memory" } },
    });
    expect(configured).toBe(storage);
    expect(getStorage()).toBe(storage);
    expect(storage.disk("memory").name).toBe("memory");
    await storage.put("a.txt", "value");
    expect((await storage.get("a.txt")).text()).resolves.toBe("value");
    expect((await storage.disk().listAll()).map((f) => f.key)).toEqual([
      "a.txt",
    ]);
  });

  test("named disks are cached and unknown disks fail closed", () => {
    initStorage({ disks: { local: { driver: "local" } } });
    expect(storage.disk("local")).toBe(storage.disk("local"));
    try {
      storage.disk("missing");
      throw new Error("expected rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(StorageError);
      expect((error as StorageError).storageCode).toBe("STORAGE_INVALID");
    }
  });

  test("resetStorage restores defaults", () => {
    initStorage({ default: "memory", disks: { memory: { driver: "memory" } } });
    resetStorage();
    expect(storage.disk().name).toBe("local");
  });

  test("fake() swaps the default disk and restore() puts it back", async () => {
    initStorage({ default: "local", disks: { local: { driver: "local" } } });
    const fake = storage.fake();
    await storage.put("a.txt", "fake-value");
    expect((await fake.disk.get("a.txt")).text()).resolves.toBe("fake-value");
    expect(fake.calls.map((call) => call.method)).toEqual(["put", "get"]);
    fake.restore();
    expect(storage.disk().name).toBe("local");
  });
});
