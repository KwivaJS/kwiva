import { describe, expect, test } from "bun:test";

import { createAuditLog } from "@kwivajs/audit";

import {
  createCollectionPreferences,
  createPanelStores,
  createShare,
  findActiveShare,
  getSetting,
  listDashboards,
  listRevisions,
  pushNotification,
  putSetting,
  revokeShare,
  saveDashboard,
  saveRevision,
  subscribe,
  unsubscribe,
} from "./stores";
import type { PanelRow } from "./collection";
import { prunePanelData } from "./prune";
import { setPanelPersistence } from "./runtime";
import { validatePanelConfig } from "../server/validate";

/** Minimal model statics backed by an array (same shape the store uses). */
function fakeModel(rows: PanelRow[] = []): object {
  const chain = (
    predicates: Array<[string, unknown]>
  ): Record<string, unknown> => {
    const matches = (row: PanelRow) =>
      predicates.every(([field, value]) => row[field] === value);
    return {
      where: (field: string, value: unknown) =>
        chain([...predicates, [field, value]]),
      orderBy: () => chain(predicates),
      limit: () => chain(predicates),
      get: async () => rows.filter(matches).map((row) => ({ ...row })),
      first: async () => {
        const row = rows.find(matches);
        return row === undefined ? undefined : { ...row };
      },
      create: async (values: PanelRow) => {
        const row = { id: crypto.randomUUID(), ...values };
        rows.push(row);
        return row;
      },
      update: async (values: PanelRow) => {
        let count = 0;
        for (const row of rows) {
          if (!matches(row)) continue;
          Object.assign(row, values);
          count += 1;
        }
        return count;
      },
      delete: async () => {
        let count = 0;
        for (let index = rows.length - 1; index >= 0; index -= 1) {
          const row = rows[index];
          if (row === undefined || !matches(row)) continue;
          rows.splice(index, 1);
          count += 1;
        }
        return count;
      },
    };
  };
  return chain([]);
}

describe("Panel stores", () => {
  test("a mounted model persists through the collection", async () => {
    const stores = createPanelStores({ models: { preferences: fakeModel() } });
    const preferences = stores.collection("preferences");
    const row = await preferences.add({
      tenantId: "t1",
      userId: "u1",
      key: "theme",
      value: "dark",
    });
    expect(String(row["id"]).length).toBeGreaterThan(0);
    expect(
      await preferences.first({ tenantId: "t1", userId: "u1", key: "theme" })
    ).toMatchObject({ value: "dark" });
    expect(
      await preferences.first({ tenantId: "t2", userId: "u1", key: "theme" })
    ).toBeUndefined();
    expect(await preferences.patch(String(row["id"]), { value: "light" })).toBe(
      1
    );
    expect(
      await preferences.first({ userId: "u1", key: "theme" })
    ).toMatchObject({ value: "light" });
    expect(await preferences.remove(String(row["id"]))).toBe(1);
    expect(await preferences.list()).toEqual([]);
  });

  test("unmounted models fall back to memory with the same semantics", async () => {
    const stores = createPanelStores();
    const views = stores.collection("views");
    await views.add({ userId: "u1", name: "A", resource: "posts" });
    await views.add({ userId: "u2", name: "B", resource: "posts" });
    expect((await views.list({ userId: "u1" })).length).toBe(1);
    expect(stores.collection("views")).toBe(views);
  });

  test("preferences round-trip through a collection", async () => {
    const stores = createPanelStores();
    const preferences = createCollectionPreferences(
      stores.collection("preferences")
    );
    await preferences.set("u1", "density", "compact", { tenantId: "t1" });
    expect(await preferences.get("u1", "density", { tenantId: "t1" })).toBe(
      "compact"
    );
    expect(
      await preferences.get("u1", "density", { tenantId: "t2" })
    ).toBeUndefined();
    await preferences.set("u1", "density", "dense", { tenantId: "t1" });
    expect((await stores.collection("preferences").list()).length).toBe(1);
    expect(await preferences.get("u1", "density", { tenantId: "t1" })).toBe(
      "dense"
    );
  });

  test("share tokens resolve only while active", async () => {
    const shares = createPanelStores().collection("shares");
    const { id, token } = await createShare(shares, {
      resource: "posts",
      resourceId: "p1",
      tenantId: "t1",
    });
    expect((await findActiveShare(shares, token))?.["resourceId"]).toBe("p1");
    expect(await findActiveShare(shares, "wrong")).toBeUndefined();
    await revokeShare(shares, id);
    expect(await findActiveShare(shares, token)).toBeUndefined();
    const expired = await createShare(shares, {
      resource: "posts",
      resourceId: "p2",
      expiresAt: new Date(Date.now() - 1000),
    });
    expect(await findActiveShare(shares, expired.token)).toBeUndefined();
  });

  test("subscriptions are idempotent and removable", async () => {
    const subscriptions = createPanelStores().collection("subscriptions");
    const input = { resource: "posts", resourceId: "p1", userId: "u1" };
    const first = await subscribe(subscriptions, input);
    const second = await subscribe(subscriptions, input);
    expect(first["id"]).toBe(second["id"]);
    expect((await subscriptions.list()).length).toBe(1);
    expect(await unsubscribe(subscriptions, input)).toBe(1);
    expect((await subscriptions.list()).length).toBe(0);
  });

  test("revisions, dashboards and settings upsert", async () => {
    const stores = createPanelStores();
    const revisions = stores.collection("revisions");
    await saveRevision(revisions, {
      resource: "posts",
      resourceId: "p1",
      author: "u1",
      snapshot: { title: "a" },
    });
    await saveRevision(revisions, {
      resource: "posts",
      resourceId: "p1",
      author: "u1",
      snapshot: { title: "b" },
    });
    expect(
      (await listRevisions(revisions, { resource: "posts", resourceId: "p1" }))
        .length
    ).toBe(2);

    const dashboards = stores.collection("dashboards");
    await saveDashboard(dashboards, {
      userId: "u1",
      name: "Main",
      layout: { a: 1 },
    });
    const updated = await saveDashboard(dashboards, {
      userId: "u1",
      name: "Main",
      layout: { a: 2 },
    });
    expect(updated["layout"]).toEqual({ a: 2 });
    expect((await listDashboards(dashboards, { userId: "u1" })).length).toBe(1);

    const settings = stores.collection("settings");
    await putSetting(settings, { scope: "panel", key: "pageSize", value: 10 });
    await putSetting(settings, { scope: "panel", key: "pageSize", value: 25 });
    expect(
      (await getSetting(settings, { scope: "panel", key: "pageSize" }))?.[
        "value"
      ]
    ).toBe(25);
    expect((await settings.list()).length).toBe(1);
  });

  test("notifications persist per user and tenant", async () => {
    const notifications = createPanelStores().collection("notifications");
    await pushNotification(notifications, {
      userId: "u1",
      kind: "mention",
      title: "Hi",
      tenantId: "t1",
    });
    await pushNotification(notifications, {
      userId: "u1",
      kind: "mention",
      title: "Other tenant",
      tenantId: "t2",
    });
    expect(
      (await notifications.list({ tenantId: "t1", userId: "u1" })).length
    ).toBe(1);
  });

  test("a key can be forced to memory even when its model is mounted", async () => {
    const rows: PanelRow[] = [];
    const stores = createPanelStores({
      models: { preferences: fakeModel(rows) },
      memory: ["preferences"],
    });
    await stores.collection("preferences").add({ key: "theme", value: "dark" });
    expect(rows.length).toBe(0);
  });

  test("retention pruning removes only expired rows", async () => {
    const day = 24 * 60 * 60 * 1000;
    const stores = createPanelStores({
      seed: {
        notifications: [
          {
            id: "old",
            createdAt: new Date(Date.now() - 2 * day).toISOString(),
          },
          { id: "new", createdAt: new Date().toISOString() },
        ],
      },
    });
    const defaults = validatePanelConfig(undefined);
    setPanelPersistence({
      stores,
      config: {
        ...defaults,
        retention: { ...defaults.retention, notificationDays: 1 },
      },
    });
    try {
      expect(await prunePanelData()).toBe(1);
      expect(
        (await stores.collection("notifications").list()).map(
          (row) => row["id"]
        )
      ).toEqual(["new"]);
    } finally {
      setPanelPersistence(undefined);
    }
  });

  test("audit retention is owned by @kwivajs/audit, not Panel pruning", async () => {
    const day = 24 * 60 * 60 * 1000;
    const stores = createPanelStores({
      seed: {
        audit: [
          { id: "old", at: new Date(Date.now() - 2 * day).toISOString() },
          { id: "new", at: new Date().toISOString() },
        ],
      },
    });
    setPanelPersistence({ stores, config: validatePanelConfig(undefined) });
    try {
      expect(await prunePanelData()).toBe(0);
      expect((await stores.collection("audit").list()).length).toBe(2);
    } finally {
      setPanelPersistence(undefined);
    }
  });

  test("the shared audit log runs over a Panel collection", async () => {
    const stores = createPanelStores();
    const log = createAuditLog({
      store: stores.collection("audit"),
      config: { redactKeys: ["password"] },
    });
    await log.record({
      actor: "u1",
      action: "update",
      subject: { type: "posts", id: "p1" },
      tenantId: "t1",
      changes: { title: "ok", password: "hunter2" },
    });
    await log.record({
      actor: "u2",
      action: "update",
      subject: { type: "posts", id: "p2" },
      tenantId: "t2",
    });
    const t1 = await log.list({ tenantId: "t1" });
    expect(t1.length).toBe(1);
    expect(t1[0]?.changes).toEqual({ title: "ok", password: "[REDACTED]" });
    expect((await log.list()).length).toBe(2);
    expect((await log.verify({ tenantId: "t1" })).ok).toBe(true);
  });
});
