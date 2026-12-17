// Shared RPC plumbing: actor/tenant resolution, ability gate, audit events.

import { currentTenant } from "@kwivajs/core";
import type { HttpContext } from "@kwivajs/http";

import type { PanelScope } from "../scope";
import type { PanelContext } from "./context";

export type Handler = (ctx: HttpContext) => unknown;

export function actorOf(ctx: HttpContext): string {
  return ctx.user?.id ?? ctx.session?.userId ?? "anonymous";
}

export function scopeOf(ctx: HttpContext): PanelScope {
  const tenantId = currentTenant()?.tenantId;
  return tenantId === undefined ? {} : { tenantId };
}

function denied(ctx: HttpContext, context: PanelContext): boolean {
  return ctx.can === undefined || !ctx.can(context.config.auth.ability);
}

function forbidden(ctx: HttpContext): Response {
  return ctx.json({ error: "FORBIDDEN" }, { status: 403 });
}

export function badRequest(ctx: HttpContext, error: string): Response {
  return ctx.json({ error }, { status: 400 });
}

export function notFound(ctx: HttpContext): Response {
  return ctx.json({ error: "NOT_FOUND" }, { status: 404 });
}

export function bodyOf(ctx: HttpContext): Record<string, unknown> {
  return typeof ctx.input.body === "object" && ctx.input.body !== null
    ? (ctx.input.body as Record<string, unknown>)
    : {};
}

export function guarded(context: PanelContext, handler: Handler): Handler {
  return (ctx) => (denied(ctx, context) ? forbidden(ctx) : handler(ctx));
}

/** Append one redacted audit event (no-op when auditing is disabled). */
export async function record(
  context: PanelContext,
  ctx: HttpContext,
  action: string,
  resource: string,
  extra: { resourceId?: string; diff?: unknown } = {}
): Promise<void> {
  if (!context.audit.enabled) return;
  const scope = scopeOf(ctx);
  await context.audit.record({
    action,
    subject: {
      type: resource,
      ...(extra.resourceId !== undefined ? { id: extra.resourceId } : {}),
    },
    ...(extra.diff !== undefined ? { changes: extra.diff } : {}),
    actor: actorOf(ctx),
    ...(scope.tenantId !== undefined ? { tenantId: scope.tenantId } : {}),
  });
}
