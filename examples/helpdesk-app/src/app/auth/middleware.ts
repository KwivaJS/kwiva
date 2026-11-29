// Shared auth + tenancy middleware. Every consumer (pages, API routes and the
// WS upgrade) passes the same stores, so a login cookie resolves everywhere.

import {
  getSession,
  guestOnly,
  requireAuth,
  resolveSessionParams,
} from "@kwiva/auth";
import { KwivaError, runWithTenant } from "@kwiva/core";
import { defineMiddleware, type HttpContext } from "@kwiva/http";

import type {
  HelpdeskServices,
  Role,
  TicketView,
  WorkspaceView,
} from "../contracts";
import { HelpdeskSessionStore } from "./helpdesk-session-store";
import { HelpdeskUserStore } from "./helpdesk-user-store";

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

const authOptions = {
  users: HelpdeskUserStore,
  store: HelpdeskSessionStore,
};

const RequireAuth = requireAuth(authOptions);
const GuestOnly = guestOnly({ ...authOptions, redirectTo: "/login" });

const wantsHtml = (accept: string | undefined): boolean =>
  accept !== undefined && accept.includes("text/html");

/** Optional auth for public pages (no 401 gate, no ambient ability scope). */
export const LoadSessionMiddleware = defineMiddleware(async (ctx, next) => {
  const params = resolveSessionParams(ctx, { store: HelpdeskSessionStore });
  const session = await getSession(ctx.request, params);
  if (session === null) return next();
  const user = await HelpdeskUserStore.findById(session.userId);
  if (user === null) return next();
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
    firstString(ctx.input.query["workspace"]) ??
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
    const workspaces = (ctx.context.services as unknown as HelpdeskServices)
      .WorkspaceService;
    const workspace: WorkspaceView | null = await workspaces.bySlug(slug);
    if (workspace === null) {
      throw new KwivaError("NOT_FOUND", `workspace "${slug}" not found`);
    }
    const role = await workspaces.memberRole(ctx.user.id, workspace.id);
    if (role === null) {
      throw new KwivaError("FORBIDDEN", "not a member of this workspace");
    }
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
    firstString(ctx.params["id"]) ?? firstString(ctx.input.query["ticketId"]);
  if (id === undefined) {
    throw new KwivaError("VALIDATION", "ticket id is required", {
      fields: { id: ["required"] },
    });
  }
  const tickets = (ctx.context.services as unknown as HelpdeskServices)
    .TicketService;
  const ticket: TicketView | null = await tickets.byId(id);
  const workspaceId = workspaceIdOf(ctx);
  if (
    ticket === null ||
    (workspaceId !== undefined && ticket.workspaceId !== workspaceId)
  ) {
    throw new KwivaError("NOT_FOUND", `ticket "${id}" not found`);
  }
  ctx.bound["ticket"] = ticket;
  return next();
});
