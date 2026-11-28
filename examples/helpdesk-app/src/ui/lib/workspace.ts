import { notFound, redirect } from "@kwiva/ui";
import type { PageLoadContext } from "@kwiva/ui";

import type {
  HelpdeskServices,
  Role,
  WorkspaceView,
} from "../../app/contracts";
import { services } from "./services";

export interface WorkspaceContext {
  readonly api: HelpdeskServices;
  readonly workspace: WorkspaceView;
  readonly role: Role;
  readonly userId: string;
}

/**
 * Shared guard for `/w/:slug/**` loads: anonymous visitors are redirected,
 * missing workspaces and non-members 404 (no existence leak). The returned
 * services are looked up from the request context, never imported at runtime.
 */
export async function requireWorkspace(
  ctx: PageLoadContext
): Promise<WorkspaceContext> {
  const user = ctx.user;
  if (user === null) redirect("/login");
  const api = services(ctx);
  if (api === undefined) notFound("Desk services are unavailable");
  const slug = ctx.params.slug;
  if (slug === undefined) notFound();
  const workspace = await api.WorkspaceService.bySlug(slug);
  if (workspace === null) notFound();
  const role = await api.WorkspaceService.memberRole(user.id, workspace.id);
  if (role === null) notFound();
  return { api, workspace, role, userId: user.id };
}

/** Build the canonical pathname for a workspace page. */
export function workspacePath(slug: string, suffix = ""): string {
  return suffix === "" ? `/w/${slug}` : `/w/${slug}/${suffix}`;
}
