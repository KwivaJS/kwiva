// Composed runtime: durable engine + SQL drivers + scheduler state.

import { describe, expect, test } from "bun:test";

import { defineJob } from "@kwivajs/jobs";

import { FakeBoss } from "./fake-boss";
import { createPgBossJobRuntime } from "./runtime";
import type { DatabaseLike } from "./sql";

class NoopDb implements DatabaseLike {
  async executeSql<T = Record<string, unknown>>(): Promise<{ rows: T[] }> {
    return { rows: [] };
  }
}

describe("createPgBossJobRuntime", () => {
  test("composes the engine, stores and scheduler state", async () => {
    const boss = new FakeBoss();
    boss.db = new NoopDb();
    const send = defineJob({ handler: () => undefined });
    const runtime = await createPgBossJobRuntime({
      boss,
      jobs: { send },
      queues: ["default"],
      installThrottleStore: false,
    });
    expect(runtime.engine).toBeDefined();
    expect(runtime.outboxStore).toBeDefined();
    expect(runtime.failedRegistry).toBeDefined();
    expect(runtime.schedulerStore).toBeDefined();
    expect(boss.started).toBe(true);
    await runtime.close();
  });
});
