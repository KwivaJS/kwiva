// Record RPCs: notifications, preferences, views, comments, attachments and
// the import/export job handles. Every mutation is tenant-scoped and audited.

import { hashShareToken, normalizeComment } from "../collaboration";
import type { PanelContext } from "./context";
import {
  actorOf,
  badRequest,
  bodyOf,
  guarded,
  notFound,
  record,
  scopeOf,
  type Handler,
} from "./rpc-support";

export function notificationsHandler(context: PanelContext): Handler {
  return guarded(context, async (ctx) => {
    const items = await context.stores.collection("notifications").list({
      ...scopeOf(ctx),
      userId: actorOf(ctx),
      orderBy: "createdAt",
      direction: "desc",
      limit: 50,
    });
    return ctx.json({ items });
  });
}

export function notificationsReadHandler(context: PanelContext): Handler {
  return guarded(context, async (ctx) => {
    const body = bodyOf(ctx);
    const ids = Array.isArray(body["ids"])
      ? body["ids"].map((id) => String(id))
      : undefined;
    const collection = context.stores.collection("notifications");
    const rows = await collection.list({
      ...scopeOf(ctx),
      userId: actorOf(ctx),
    });
    let updated = 0;
    for (const row of rows) {
      if (ids !== undefined && !ids.includes(String(row["id"]))) continue;
      if (row["readAt"] !== undefined) continue;
      await collection.patch(String(row["id"]), {
        readAt: new Date().toISOString(),
      });
      updated += 1;
    }
    return ctx.json({ ok: true, updated });
  });
}

export function preferencesGetHandler(context: PanelContext): Handler {
  return guarded(context, async (ctx) => {
    const raw = ctx.input.query["key"];
    const keys = (Array.isArray(raw) ? raw.join(",") : String(raw ?? ""))
      .split(",")
      .map((key) => key.trim())
      .filter((key) => key.length > 0);
    const values: Record<string, unknown> = {};
    for (const key of keys) {
      const value = await context.preferences.get(
        actorOf(ctx),
        key,
        scopeOf(ctx)
      );
      if (value !== undefined) values[key] = value;
    }
    return ctx.json({ values });
  });
}

export function preferencesPutHandler(context: PanelContext): Handler {
  return guarded(context, async (ctx) => {
    const body = bodyOf(ctx);
    const key = String(body["key"] ?? "").trim();
    if (key === "") return badRequest(ctx, "key is required");
    await context.preferences.set(
      actorOf(ctx),
      key,
      body["value"],
      scopeOf(ctx)
    );
    await record(context, ctx, "update", "panel.preferences", {
      diff: { key },
    });
    return ctx.json({ ok: true });
  });
}

export function viewsGetHandler(context: PanelContext): Handler {
  return guarded(context, async (ctx) => {
    const resource = String(ctx.input.query["resource"] ?? "");
    const views = await context.stores.collection("views").list({
      ...scopeOf(ctx),
      userId: actorOf(ctx),
      ...(resource !== "" ? { resource } : {}),
      orderBy: "createdAt",
      direction: "desc",
    });
    return ctx.json({ views });
  });
}

export function viewsPostHandler(context: PanelContext): Handler {
  return guarded(context, async (ctx) => {
    const body = bodyOf(ctx);
    const view = await context.stores.collection("views").add({
      ...scopeOf(ctx),
      userId: actorOf(ctx),
      resource: String(body["resource"] ?? ""),
      name: String(body["name"] ?? "View"),
      query: body["query"] ?? {},
    });
    await record(context, ctx, "create", "panel.views", {
      resourceId: String(view["id"]),
    });
    return ctx.json({ ok: true, view });
  });
}

export function commentHandler(context: PanelContext): Handler {
  return guarded(context, async (ctx) => {
    const body = bodyOf(ctx);
    const comment = normalizeComment({
      resource: String(body["resource"] ?? ""),
      resourceId: String(body["resourceId"] ?? ""),
      author: actorOf(ctx),
      body: String(body["body"] ?? ""),
    });
    const stored = await context.stores.collection("comments").add({
      ...scopeOf(ctx),
      ...comment,
    });
    await record(context, ctx, "create", "panel.comments", {
      resourceId: comment.resourceId,
    });
    return ctx.json({ ok: true, comment: stored });
  });
}

export function attachmentHandler(context: PanelContext): Handler {
  return guarded(context, async (ctx) => {
    const body = bodyOf(ctx);
    const name = String(body["name"] ?? "");
    const path = String(body["path"] ?? "");
    const size = Number(body["size"] ?? 0);
    if (name === "" || path === "")
      return badRequest(ctx, "name and path are required");
    if (!Number.isFinite(size) || size <= 0)
      return badRequest(ctx, "size must be positive");
    if (size > context.config.uploads.maxMb * 1024 * 1024)
      return badRequest(ctx, "attachment exceeds uploads.maxMb");
    const attachment = await context.stores.collection("attachments").add({
      ...scopeOf(ctx),
      resource: String(body["resource"] ?? ""),
      resourceId: String(body["resourceId"] ?? ""),
      name,
      path,
      size,
    });
    await record(context, ctx, "create", "panel.attachments", {
      resourceId: String(attachment["resourceId"] ?? ""),
    });
    return ctx.json({ ok: true, attachment });
  });
}

export function importHandler(context: PanelContext): Handler {
  return guarded(context, async (ctx) => {
    const body = bodyOf(ctx);
    const job = await context.stores.collection("imports").add({
      ...scopeOf(ctx),
      resource: String(body["resource"] ?? ""),
      actor: actorOf(ctx),
      status: "queued",
      rows: body["rows"] ?? null,
      errors: body["errors"] ?? null,
    });
    await record(context, ctx, "import", String(job["resource"] ?? ""), {
      resourceId: String(job["id"]),
    });
    return ctx.json({ ok: true, queued: true, id: job["id"] });
  });
}

export function importStatusHandler(context: PanelContext): Handler {
  return guarded(context, async (ctx) => {
    const id = String(ctx.input.params["id"] ?? "");
    const job = await context.stores
      .collection("imports")
      .first({ ...scopeOf(ctx), id });
    if (job === undefined) return notFound(ctx);
    return ctx.json({ import: job });
  });
}

export function exportHandler(context: PanelContext): Handler {
  return guarded(context, async (ctx) => {
    const body = bodyOf(ctx);
    const token = crypto.randomUUID();
    const job = await context.stores.collection("exports").add({
      ...scopeOf(ctx),
      resource: String(body["resource"] ?? ""),
      actor: actorOf(ctx),
      status: "queued",
      tokenHash: await hashShareToken(token),
    });
    await record(context, ctx, "export", String(job["resource"] ?? ""), {
      resourceId: String(job["id"]),
    });
    return ctx.json({ ok: true, id: job["id"], token });
  });
}

export function exportStatusHandler(context: PanelContext): Handler {
  return guarded(context, async (ctx) => {
    const id = String(ctx.input.params["id"] ?? "");
    const job = await context.stores
      .collection("exports")
      .first({ ...scopeOf(ctx), id });
    if (job === undefined) return notFound(ctx);
    const token = String(ctx.input.query["token"] ?? "");
    if (token !== "" && (await hashShareToken(token)) !== job["tokenHash"]) {
      return ctx.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    return ctx.json({
      export: {
        id: job["id"],
        resource: job["resource"],
        status: job["status"],
        createdAt: job["createdAt"],
        ...(token !== "" && job["path"] !== undefined
          ? { download: job["path"] }
          : {}),
      },
    });
  });
}
