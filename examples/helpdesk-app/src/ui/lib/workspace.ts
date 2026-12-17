import { notFound, redirect } from "@kwivajs/ui";
import type { PageLoadContext } from "@kwivajs/ui";
import type { ServiceApi } from "@kwivajs/core";

import type { Role, WorkspaceView } from "#/app/contracts";
import type { ActivityService } from "#/modules/desk/services/activity-service";
import type { AttachmentService } from "#/modules/desk/services/attachment-service";
import type { TicketService } from "#/modules/desk/services/ticket-service";
import type { WorkspaceService } from "#/modules/workspace/services/workspace-service";
import { pageService } from "./services";

export interface WorkspaceContext {
  readonly workspace: WorkspaceView;
  readonly role: Role;
  readonly userId: string;
  readonly ticketService: ServiceApi<typeof TicketService>;
  readonly workspaceService: ServiceApi<typeof WorkspaceService>;
  readonly activity: ServiceApi<typeof ActivityService>;
  readonly attachment: ServiceApi<typeof AttachmentService>;
}

/**
 * Shared guard for `/w/:slug/**` loads: anonymous visitors are redirected,
 * missing workspaces and non-members 404 (no existence leak). Services are
 * read from the request context, never imported at runtime. No
 * `HelpdeskServices` / `*ServiceApi`.
 */
export async function requireWorkspace(
  ctx: PageLoadContext
): Promise<WorkspaceContext> {
  const user = ctx.user;
  if (user === null) redirect("/login");
  const slug = ctx.params.slug;
  if (slug === undefined) notFound();
  const workspaceService = pageService<typeof WorkspaceService>(
    ctx,
    "workspace.WorkspaceService"
  );
  const ticketService = pageService<typeof TicketService>(
    ctx,
    "desk.TicketService"
  );
  const activity = pageService<typeof ActivityService>(
    ctx,
    "desk.ActivityService"
  );
  const attachment = pageService<typeof AttachmentService>(
    ctx,
    "desk.AttachmentService"
  );
  if (
    workspaceService === undefined ||
    ticketService === undefined ||
    activity === undefined ||
    attachment === undefined
  )
    notFound("Desk services are unavailable");
  const workspace = await workspaceService.bySlug(slug);
  if (workspace === null) notFound();
  const role = await workspaceService.memberRole(user.id, workspace.id);
  if (role === null) notFound();
  return {
    workspace,
    role,
    userId: user.id,
    ticketService,
    workspaceService,
    activity,
    attachment,
  };
}

/** Build the canonical pathname for a workspace page. */
export function workspacePath(slug: string, suffix = ""): string {
  return suffix === "" ? `/w/${slug}` : `/w/${slug}/${suffix}`;
}
