import { describe, expect, test } from "bun:test";

import { createAuditLog, type AuditLog } from "./log";
import {
  createMemoryAuditStore,
  type AuditRow,
  type AuditRowStore,
} from "../store";

const TENANT = "t1";

function clock(start = Date.parse("2026-01-01T00:00:00.000Z")): () => Date {
  let tick = 0;
  return () => new Date(start + tick++ * 1000);
}

function log(store: AuditRowStore = createMemoryAuditStore()): AuditLog {
  return createAuditLog({
    store,
    config: { retentionDays: 1, includeIp: true, includeUserAgent: true },
    now: clock(),
  });
}

async function seed(
  log: AuditLog,
  count: number,
  tenantId = TENANT
): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    await log.record({
      action: index % 2 === 0 ? "Post.created" : "Post.updated",
      subject: { type: "Post", id: `p${index}` },
      actor: `u${index}`,
      tenantId,
      changes: { index: { to: index } },
    });
  }
}

/** Wraps a store and lets a test corrupt what readers see. */
function tampering(
  store: AuditRowStore,
  mutate: (rows: AuditRow[]) => AuditRow[]
): AuditRowStore {
  return {
    ...store,
    async list(filter) {
      return mutate(await store.list(filter));
    },
  };
}

describe("audit log", () => {
  test("events are hash-chained per tenant", async () => {
    const sink = log();
    await seed(sink, 2, "t1");
    await seed(sink, 1, "t2");
    const t1 = await sink.exportAll({ tenantId: "t1" });
    expect(t1.length).toBe(2);
    expect(t1[0]?.prevHash).not.toBe(t1[1]?.prevHash);
    // Ascending identity: the older event is the tail after exportAll's desc.
    const older = t1[1];
    const newer = t1[0];
    expect(newer?.prevHash).toBe(older?.hash as string);
    expect((await sink.verify({ tenantId: "t1" })).ok).toBe(true);
    expect((await sink.verify({ tenantId: "t2" })).ok).toBe(true);
  });

  test("queries isolate tenants and filter actor/action/subject/time", async () => {
    const sink = log();
    await seed(sink, 3, "t1");
    await seed(sink, 2, "t2");
    expect((await sink.list({ tenantId: "t1" })).length).toBe(3);
    expect((await sink.list({ tenantId: "t2" })).length).toBe(2);
    expect((await sink.list({ tenantId: "t1", actor: "u1" })).length).toBe(1);
    expect(
      (await sink.list({ tenantId: "t1", action: "Post.created" })).length
    ).toBe(2);
    expect(
      (
        await sink.list({
          tenantId: "t1",
          subjectType: "Post",
          subjectId: "p2",
        })
      ).length
    ).toBe(1);
    const first = (await sink.list({ tenantId: "t1" }))[0];
    const page = await sink.list({
      tenantId: "t1",
      from: first?.at,
      to: first?.at,
    });
    expect(page.length).toBe(1);
  });

  test("cursor pagination walks every event exactly once", async () => {
    const sink = log();
    await seed(sink, 5);
    const seen: string[] = [];
    let cursor: string | undefined;
    for (;;) {
      const page = await sink.query({
        tenantId: TENANT,
        limit: 2,
        ...(cursor !== undefined ? { cursor } : {}),
      });
      seen.push(...page.events.map((event) => event.id));
      if (page.nextCursor === undefined) break;
      cursor = page.nextCursor;
    }
    expect(seen.length).toBe(5);
    expect(new Set(seen).size).toBe(5);
  });

  test("redaction happens before storage and hashing", async () => {
    const sink = log();
    await sink.record({
      action: "User.updated",
      subject: { type: "User", id: "u1" },
      tenantId: TENANT,
      changes: { name: "A", password: "hunter2", nested: { apiToken: "x" } },
    });
    const [event] = await sink.list({ tenantId: TENANT });
    expect(event?.changes).toEqual({
      name: "A",
      password: "[REDACTED]",
      nested: { apiToken: "[REDACTED]" },
    });
    expect(JSON.stringify(event)).not.toContain("hunter2");
    expect((await sink.verify({ tenantId: TENANT })).ok).toBe(true);
  });

  test("retention pruning removes expired rows and yields an anchor", async () => {
    let now = new Date("2026-01-01T00:00:00.000Z");
    const sink = createAuditLog({
      store: createMemoryAuditStore(),
      config: { retentionDays: 1 },
      now: () => now,
    });
    const old = await sink.record({
      action: "Post.created",
      subject: { type: "Post", id: "p1" },
      tenantId: TENANT,
    });
    now = new Date("2026-01-03T00:00:00.000Z");
    await sink.record({
      action: "Post.updated",
      subject: { type: "Post", id: "p1" },
      tenantId: TENANT,
    });
    const result = await sink.prune({ now });
    expect(result.removed).toBe(1);
    expect(result.anchors[TENANT]).toBe(old?.hash as string);
    expect((await sink.list({ tenantId: TENANT })).length).toBe(1);
    // The retained head no longer links to genesis: verify from the anchor.
    expect((await sink.verify({ tenantId: TENANT })).reason).toBe("prev-hash");
    expect(
      (
        await sink.verify({
          tenantId: TENANT,
          anchor: result.anchors[TENANT] as string,
        })
      ).ok
    ).toBe(true);
  });

  test("retention 0 keeps everything", async () => {
    const sink = createAuditLog({
      store: createMemoryAuditStore(),
      config: { retentionDays: 0 },
    });
    await seed(sink, 2);
    expect((await sink.prune()).removed).toBe(0);
    expect((await sink.list({ tenantId: TENANT })).length).toBe(2);
  });

  test("disabled auditing records nothing", async () => {
    const sink = createAuditLog({
      store: createMemoryAuditStore(),
      config: { enabled: false },
    });
    expect(
      await sink.record({ action: "a", subject: { type: "Post" } })
    ).toBeUndefined();
    expect((await sink.list()).length).toBe(0);
  });

  test("tampering is detected; deleting a link breaks prev-hash", async () => {
    const store = createMemoryAuditStore();
    const sink = log(store);
    await seed(sink, 3);

    const edited = createAuditLog({
      store: tampering(store, (rows) =>
        rows.map((row, index) =>
          index === 1 ? { ...row, actor: "intruder" } : row
        )
      ),
    });
    const edit = await edited.verify({ tenantId: TENANT });
    expect(edit.ok).toBe(false);
    expect(edit.reason).toBe("hash");

    const dropped = createAuditLog({
      store: tampering(store, (rows) =>
        rows.filter((row) => row["id"] !== rows[1]?.["id"])
      ),
    });
    const gap = await dropped.verify({ tenantId: TENANT });
    expect(gap.ok).toBe(false);
    expect(gap.reason).toBe("prev-hash");
  });

  test("the global (no tenant) chain is separate and verifiable", async () => {
    const sink = log();
    await sink.record({ action: "system.boot", subject: { type: "System" } });
    await sink.record({ action: "system.tick", subject: { type: "System" } });
    await seed(sink, 1, TENANT);
    expect((await sink.list({ tenantId: "" })).length).toBe(2);
    const global = (await sink.list()).filter(
      (event) => event.tenantId === undefined
    );
    expect(global.length).toBe(2);
    expect((await sink.verify()).ok).toBe(true);
  });

  test("invalid input is rejected", async () => {
    const sink = log();
    await expect(
      sink.record({ action: "", subject: { type: "Post" } })
    ).rejects.toThrow("audit.action");
    await expect(
      sink.record({ action: "a", subject: { type: "" } })
    ).rejects.toThrow("audit.subject.type");
  });
});
