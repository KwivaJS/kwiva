// `BootedRoot.shutdown()` ordering (ADR-0137): drain/stop the server, dispose
// the kernel, then close the app-owned database.

import { describe, expect, test } from "bun:test";

import { makeShutdown } from "./boot-app-root";

describe("makeShutdown", () => {
  test("server → kernel → app-owned database", async () => {
    const calls: string[] = [];
    const server = {
      shutdown: async () => {
        calls.push("server");
      },
    };
    const kernel = {
      dispose: async () => {
        calls.push("kernel");
      },
    };
    const database = {
      destroy: async () => {
        calls.push("database");
      },
    };
    await makeShutdown(server as never, kernel as never, { database })();
    expect(calls).toEqual(["server", "kernel", "database"]);
  });

  test("a failing step still runs the remaining teardown", async () => {
    const calls: string[] = [];
    const server = {
      shutdown: async () => {
        calls.push("server");
        throw new Error("stop failed");
      },
    };
    const kernel = {
      dispose: async () => {
        calls.push("kernel");
      },
    };
    const database = {
      destroy: async () => {
        calls.push("database");
      },
    };
    await expect(
      makeShutdown(server as never, kernel as never, { database })()
    ).rejects.toThrow("stop failed");
    expect(calls).toEqual(["server", "kernel", "database"]);
  });
});
