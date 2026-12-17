import { describe, expect, test } from "bun:test";

import type { HttpContext } from "@kwivajs/http";

import { hashShareToken } from "../collaboration";
import { validatePanelConfig } from "./validate";
import { buildPanelContext, type PanelContext } from "./context";
import { handlerFor } from "./rpc-handlers";

function fakeCtx(
  options: {
    body?: unknown;
    query?: Record<string, string>;
    params?: Record<string, string>;
    can?: (ability: string) => boolean;
  } = {}
): HttpContext {
  return {
    input: {
      body: options.body,
      query: options.query ?? {},
      params: options.params ?? {},
      headers: {},
      cookies: {},
    },
    user: { id: "u1" },
    can: options.can ?? (() => true),
    json: (data: unknown, init?: ResponseInit) => Response.json(data, init),
  } as unknown as HttpContext;
}

async function call(
  name: string,
  ctx: HttpContext,
  context: PanelContext
): Promise<{ status: number; body: Record<string, unknown> }> {
  const result = await handlerFor(name, context)(ctx);
  if (result instanceof Response) {
    return {
      status: result.status,
      body: (await result.json()) as Record<string, unknown>,
    };
  }
  return { status: 200, body: result as Record<string, unknown> };
}

function context(
  overrides: Parameters<typeof buildPanelContext>[0] extends infer T
    ? Partial<T>
    : never = {}
): PanelContext {
  return buildPanelContext({
    config: validatePanelConfig(undefined),
    ...overrides,
  });
}

describe("Panel RPC handlers", () => {
  test("a forbidden ability short-circuits every guarded route", async () => {
    const ctx = fakeCtx({ can: () => false });
    expect((await call("panelHealth", ctx, context())).status).toBe(403);
    expect((await call("panelViewsGet", ctx, context())).status).toBe(403);
    expect((await call("panelAudit", ctx, context())).status).toBe(403);
  });

  test("preferences persist and read back per actor", async () => {
    const panel = context();
    const put = await call(
      "panelPreferencesPut",
      fakeCtx({ body: { key: "theme", value: "dark" } }),
      panel
    );
    expect(put.status).toBe(200);
    const get = await call(
      "panelPreferencesGet",
      fakeCtx({ query: { key: "theme" } }),
      panel
    );
    expect(get.body).toEqual({ values: { theme: "dark" } });
    const missing = await call(
      "panelPreferencesGet",
      fakeCtx({ query: { key: "unknown" } }),
      panel
    );
    expect(missing.body).toEqual({ values: {} });
  });

  test("preferences reject an empty key", async () => {
    const res = await call(
      "panelPreferencesPut",
      fakeCtx({ body: {} }),
      context()
    );
    expect(res.status).toBe(400);
  });

  test("saved views round-trip through the store", async () => {
    const panel = context();
    const created = await call(
      "panelViewsPost",
      fakeCtx({
        body: { resource: "posts", name: "Mine", query: { page: 2 } },
      }),
      panel
    );
    expect(created.status).toBe(200);
    const listed = await call(
      "panelViewsGet",
      fakeCtx({ query: { resource: "posts" } }),
      panel
    );
    const views = listed.body["views"] as Array<Record<string, unknown>>;
    expect(views.length).toBe(1);
    expect(views[0]).toMatchObject({ name: "Mine", query: { page: 2 } });
  });

  test("comments and attachments are persisted", async () => {
    const panel = context();
    const comment = await call(
      "panelComments",
      fakeCtx({
        body: { resource: "posts", resourceId: "p1", body: "  hello  " },
      }),
      panel
    );
    expect((comment.body["comment"] as { body: string }).body).toBe("hello");
    const attachment = await call(
      "panelAttachments",
      fakeCtx({
        body: {
          resource: "posts",
          resourceId: "p1",
          name: "a.pdf",
          path: "s3:a",
          size: 10,
        },
      }),
      panel
    );
    expect(attachment.status).toBe(200);
    const invalid = await call(
      "panelAttachments",
      fakeCtx({ body: { name: "", path: "", size: 0 } }),
      panel
    );
    expect(invalid.status).toBe(400);
  });

  test("actions are idempotent and their results are stored", async () => {
    let calls = 0;
    const panel = context({
      actionHandlers: {
        publish: () => {
          calls += 1;
          return "published";
        },
      },
    });
    const body = {
      action: "publish",
      input: { id: "p1" },
      idempotencyKey: "k1",
    };
    const first = await call("panelAction", fakeCtx({ body }), panel);
    const second = await call("panelAction", fakeCtx({ body }), panel);
    expect(calls).toBe(1);
    expect(first.body).toEqual(second.body);
    expect(first.body).toMatchObject({ ok: true, value: "published" });
    const stored = await panel.stores.collection("actionRequests").list();
    expect(stored.length).toBe(1);
    expect(stored[0]).toMatchObject({ status: "done", idempotencyKey: "k1" });
  });

  test("exports store a hash, never the raw token", async () => {
    const panel = context();
    const res = await call(
      "panelExport",
      fakeCtx({ body: { resource: "posts" } }),
      panel
    );
    const token = String(res.body["token"]);
    const [row] = await panel.stores.collection("exports").list();
    expect(row?.["tokenHash"]).toBe(await hashShareToken(token));
    expect(row?.["tokenHash"]).not.toBe(token);
    expect(row?.["status"]).toBe("queued");
  });

  test("imports are queued as persisted records", async () => {
    const panel = context();
    const res = await call(
      "panelImport",
      fakeCtx({ body: { resource: "posts", rows: 3 } }),
      panel
    );
    expect(res.body).toMatchObject({ ok: true, queued: true });
    const [row] = await panel.stores.collection("imports").list();
    expect(row).toMatchObject({
      resource: "posts",
      status: "queued",
      actor: "u1",
    });
  });

  test("notifications list only the current actor", async () => {
    const panel = context();
    await panel.stores
      .collection("notifications")
      .add({ userId: "u1", kind: "mention", title: "Hi" });
    await panel.stores
      .collection("notifications")
      .add({ userId: "u2", kind: "mention", title: "Theirs" });
    const res = await call("panelNotifications", fakeCtx(), panel);
    const items = res.body["items"] as Array<Record<string, unknown>>;
    expect(items.length).toBe(1);
    expect(items[0]?.["title"]).toBe("Hi");
  });

  test("notifications can be marked read", async () => {
    const panel = context();
    const collection = panel.stores.collection("notifications");
    await collection.add({ userId: "u1", kind: "mention", title: "A" });
    await collection.add({ userId: "u1", kind: "mention", title: "B" });
    const res = await call(
      "panelNotificationsRead",
      fakeCtx({ body: {} }),
      panel
    );
    expect(res.body).toMatchObject({ ok: true, updated: 2 });
    const items = (await call("panelNotifications", fakeCtx(), panel)).body[
      "items"
    ] as Array<Record<string, unknown>>;
    expect(items.every((item) => item["readAt"] !== undefined)).toBe(true);
  });

  test("import status returns the persisted row or 404", async () => {
    const panel = context();
    const created = await call(
      "panelImport",
      fakeCtx({ body: { resource: "posts" } }),
      panel
    );
    const id = String(created.body["id"]);
    const found = await call(
      "panelImportStatus",
      fakeCtx({ params: { id } }),
      panel
    );
    expect(found.status).toBe(200);
    expect((found.body["import"] as Record<string, unknown>)["id"]).toBe(id);
    const missing = await call(
      "panelImportStatus",
      fakeCtx({ params: { id: "nope" } }),
      panel
    );
    expect(missing.status).toBe(404);
  });

  test("export status requires the matching token", async () => {
    const panel = context();
    const created = await call(
      "panelExport",
      fakeCtx({ body: { resource: "posts" } }),
      panel
    );
    const id = String(created.body["id"]);
    const token = String(created.body["token"]);
    const ok = await call(
      "panelExportStatus",
      fakeCtx({ params: { id }, query: { token } }),
      panel
    );
    expect(ok.status).toBe(200);
    expect((ok.body["export"] as Record<string, unknown>)["status"]).toBe(
      "queued"
    );
    const denied = await call(
      "panelExportStatus",
      fakeCtx({ params: { id }, query: { token: "wrong" } }),
      panel
    );
    expect(denied.status).toBe(403);
  });

  test("ops screens are served from the adapter registry", async () => {
    const panel = context();
    await panel.audit.record({
      actor: "u1",
      action: "update",
      subject: { type: "posts", id: "p1" },
    });
    const audit = await call(
      "panelOps",
      fakeCtx({ query: { screen: "audit" } }),
      panel
    );
    expect(audit.status).toBe(200);
    const snapshot = audit.body["snapshot"] as Record<string, unknown>;
    expect(snapshot["available"]).toBe(true);
    expect((snapshot["rows"] as unknown[]).length).toBe(1);
    const queue = await call(
      "panelOps",
      fakeCtx({ query: { screen: "queue" } }),
      panel
    );
    expect(
      (queue.body["snapshot"] as Record<string, unknown>)["available"]
    ).toBe(false);
    const bad = await call(
      "panelOps",
      fakeCtx({ query: { screen: "nope" } }),
      panel
    );
    expect(bad.status).toBe(400);
  });

  test("audit records mutations", async () => {
    const panel = context();
    await call(
      "panelPreferencesPut",
      fakeCtx({ body: { key: "theme", value: "dark" } }),
      panel
    );
    const res = await call("panelAudit", fakeCtx(), panel);
    const events = res.body["events"] as Array<Record<string, unknown>>;
    expect(events.length).toBe(1);
    expect(events[0]).toMatchObject({
      action: "update",
      subject: { type: "panel.preferences" },
      actor: "u1",
    });
  });
});
