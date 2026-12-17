import { describe, expect, test } from "bun:test";

import { createAuditLog, createMemoryAuditStore } from "@kwivajs/audit";

import {
  auditOps,
  createOpsSource,
  eventsOps,
  healthOps,
  settingsOps,
} from "./source";

describe("Panel ops source", () => {
  test("a screen with no adapter is explicitly unavailable", async () => {
    const source = createOpsSource({});
    expect(source.available("queue")).toBe(false);
    const snapshot = await source.snapshot("queue");
    expect(snapshot.available).toBe(false);
    expect(snapshot.reason).toContain("queue");
    expect(snapshot.rows).toEqual([]);
  });

  test("an installed adapter is available and carries its payload", async () => {
    const source = createOpsSource({
      health: healthOps(async () => ({ database: true, migrations: 12 })),
    });
    expect(source.available("health")).toBe(true);
    const snapshot = await source.snapshot("health");
    expect(snapshot.available).toBe(true);
    expect(snapshot.stats).toEqual([
      { label: "database", value: "ok" },
      { label: "migrations", value: 12 },
    ]);
  });

  test("a failing boolean probe is marked dangerous", async () => {
    const source = createOpsSource({
      health: healthOps(async () => ({ database: false })),
    });
    const snapshot = await source.snapshot("health");
    expect(snapshot.stats[0]).toMatchObject({
      value: "failing",
      tone: "danger",
    });
  });

  test("audit rows are tenant-scoped", async () => {
    const log = createAuditLog({ store: createMemoryAuditStore() });
    await log.record({
      tenantId: "t1",
      actor: "u1",
      action: "update",
      subject: { type: "posts", id: "p1" },
    });
    await log.record({
      tenantId: "t2",
      actor: "u2",
      action: "update",
      subject: { type: "posts", id: "p2" },
    });
    const source = createOpsSource({ audit: auditOps(log) });
    const snapshot = await source.snapshot("audit", { tenantId: "t1" });
    expect(snapshot.rows.length).toBe(1);
    expect(snapshot.rows[0]?.cells["actor"]).toBe("u1");
    expect(snapshot.rows[0]?.cells["subject"]).toBe("posts:p1");
  });

  test("settings are redacted before rendering", async () => {
    const source = createOpsSource({
      settings: settingsOps({
        auth: { secret: "hunter2", baseUrl: "http://x" },
      }),
    });
    const snapshot = await source.snapshot("settings");
    const value = String(snapshot.rows[0]?.cells["value"]);
    expect(value).not.toContain("hunter2");
    expect(value).toContain("[REDACTED]");
    expect(value).toContain("http://x");
  });

  test("recent events become rows", async () => {
    const source = createOpsSource({
      events: eventsOps(() => [
        { id: "e1", name: "ticket.created", payload: { n: 1 } },
      ]),
    });
    const snapshot = await source.snapshot("events");
    expect(snapshot.rows[0]?.cells["name"]).toBe("ticket.created");
    expect(snapshot.rows[0]?.cells["payload"]).toBe('{"n":1}');
  });
});
