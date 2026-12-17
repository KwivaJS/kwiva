import { loadService } from "@kwivajs/core";
import { ProfileService } from "#/modules/workspace/services/profile-service";
import { TicketService } from "#/modules/desk/services/ticket-service";
import { WorkspaceService } from "#/modules/workspace/services/workspace-service";
// Shared auth + tenancy middleware. Every consumer (pages, API routes and the
// WS upgrade) resolves the same Better Auth instance and workspace, so a
// login cookie means the same thing everywhere.

import {
  guestOnly,
  requireAuth,
  resolveAuthInstance,
  resolveSession,
} from "@kwivajs/auth";
import { KwivaError, runWithTenant } from "@kwivajs/core";
import { defineMiddleware, type HttpContext } from "@kwivajs/http";

import type { Role, TicketView } from "#/app/contracts";

type Extended = HttpContext & {
  workspaceId?: string;
  workspaceRole?: Role;
  workspaceSlug?: string;
};

/** Workspace id resolved by `ResolveWorkspaceMiddleware` (undefined in public routes). */
export const workspaceIdOf = (ctx: HttpContext): string | undefined =>
  (ctx as Extended).workspaceId;

/** Membership role resolved alongside the workspace. */
export const workspaceRoleOf = (ctx: HttpContext): Role | undefined =>
  (ctx as Extended).workspaceRole;

const firstString = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

const RequireAuth = requireAuth();
const GuestOnly = guestOnly({ redirectTo: "/login" });

const wantsHtml = (accept: string | undefined): boolean =>
  accept !== undefined && accept.includes("text/html");

/** Optional auth for public pages (no 401 gate, no ambient ability scope). */
export const LoadSessionMiddleware = defineMiddleware(async (ctx, next) => {
  const instance = resolveAuthInstance(ctx, {});
  const { session, user } = await resolveSession(instance, ctx.request);
  if (session === null || user === null) return next();
  // Better Auth owns credentials; the app profile row (same id) owns the
  // relational identity tickets, comments and memberships point at.
  await loadService(ProfileService, ctx).ensure(user);
  return next({ session, user });
});

/** Page-facing auth gate: 401 becomes a login redirect for HTML callers. */
export const EnsureAuthenticatedMiddleware = defineMiddleware(
  async (ctx, next) => {
    const result = await RequireAuth.step(ctx, next);
    if (
      result instanceof Response &&
      result.status === 401 &&
      wantsHtml(ctx.headers["accept"])
    ) {
      return ctx.redirect("/login");
    }
    return result;
  }
);

/** Guest-only gate for login/register routes and pages. */
export const GuestOnlyMiddleware = defineMiddleware((ctx, next) =>
  GuestOnly.step(ctx, next)
);

function requestedSlug(ctx: HttpContext): string | undefined {
  const user = ctx.user as { workspaceId?: string } | null;
  return (
    firstString(ctx.params["slug"]) ??
    firstString(ctx.headers["x-workspace"]) ??
    firstString(ctx.query["workspace"]) ??
    firstString(user?.workspaceId)
  );
}

/**
 * Resolve the active workspace from `:slug`, `x-workspace`, `?workspace=`, or
 * the session user's workspace, verify membership, and install the tenant
 * scope. Services re-enter `runWithTenant` with the id we attach to ctx (the
 * HTTP pipeline re-enters only the auth scope around handlers).
 */
export const ResolveWorkspaceMiddleware = defineMiddleware(
  async (ctx, next) => {
    const slug = requestedSlug(ctx);
    if (slug === undefined) {
      throw new KwivaError("VALIDATION", "workspace is required", {
        fields: { workspace: ["required"] },
      });
    }
    if (ctx.user === null) {
      throw new KwivaError("UNAUTHORIZED", "Authentication required");
    }
    const workspaces = loadService(WorkspaceService, ctx);
    const resolved = await workspaces.resolveForUser(ctx.user.id, slug);
    if (resolved === null) {
      throw new KwivaError("NOT_FOUND", `workspace "${slug}" not found`);
    }
    const { workspace, role } = resolved;
    Object.assign(ctx, {
      workspaceId: workspace.id,
      workspaceRole: role,
      workspaceSlug: workspace.slug,
    });
    return runWithTenant({ tenantId: workspace.id }, () =>
      next({
        workspaceId: workspace.id,
        workspaceRole: role,
        workspaceSlug: workspace.slug,
      } as unknown as Partial<HttpContext>)
    );
  }
);

/** Elevated (owner/agent) membership gate for triage mutations. */
export const RequireMembershipMiddleware = defineMiddleware((ctx, next) => {
  const role = workspaceRoleOf(ctx);
  if (role !== "owner" && role !== "agent") {
    throw new KwivaError("FORBIDDEN", "agent membership required");
  }
  return next();
});

/** Bind `:id` (or `?ticketId=`) to a tenant-visible ticket view. */
export const BindTicketMiddleware = defineMiddleware(async (ctx, next) => {
  const id =
    firstString(ctx.params["id"]) ?? firstString(ctx.query["ticketId"]);
  if (id === undefined) {
    throw new KwivaError("VALIDATION", "ticket id is required", {
      fields: { id: ["required"] },
    });
  }
  const tickets = loadService(TicketService, ctx);
  const workspaceId = workspaceIdOf(ctx);
  if (workspaceId === undefined) {
    throw new KwivaError("VALIDATION", "workspace is required", {
      fields: { workspace: ["required"] },
    });
  }
  const ticket: TicketView | null = await tickets.byId(workspaceId, id);
  if (ticket === null) {
    throw new KwivaError("NOT_FOUND", `ticket "${id}" not found`);
  }
  ctx.bound["ticket"] = ticket;
  return next();
});
