import { defineService, KwivaError } from "@kwiva/core";

import type { RegisterWorkspaceInput, Role, WorkspaceView } from "../contracts";
import { Membership } from "../models/membership";
import { Workspace } from "../models/workspace";
import { inTenant } from "./scope";

interface WorkspaceRow {
  id: string;
  slug: string;
  name: string;
  settings?: unknown;
}

interface MembershipRow {
  role?: string;
}

const ROLES: readonly Role[] = ["owner", "agent", "viewer"];

const isRole = (value: unknown): value is Role =>
  typeof value === "string" && ROLES.includes(value.toLowerCase() as Role);

const toView = (row: WorkspaceRow): WorkspaceView => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  settings:
    typeof row.settings === "object" && row.settings !== null
      ? (row.settings as Record<string, unknown>)
      : {},
});

async function lookupRole(
  userId: string,
  workspaceId: string
): Promise<Role | null> {
  const row = await Membership.where("workspace_id", workspaceId)
    .where("user_id", userId)
    .first();
  const role = (row as unknown as MembershipRow | null)?.role;
  return isRole(role) ? (role.toLowerCase() as Role) : null;
}

/** Workspace registration and membership lookup (sync role checks for policies). */
export const WorkspaceService = defineService<{
  bySlug(slug: string): Promise<WorkspaceView | null>;
  register(input: RegisterWorkspaceInput): Promise<WorkspaceView>;
  memberRole(userId: string, workspaceId: string): Promise<Role | null>;
  assertMember(userId: string, workspaceId: string): Promise<Role>;
  update(slug: string, name: string): Promise<WorkspaceView>;
}>(() => ({
  async bySlug(slug: string): Promise<WorkspaceView | null> {
    const row = await Workspace.where("slug", slug).first();
    return row === null ? null : toView(row as unknown as WorkspaceRow);
  },

  async register(input: RegisterWorkspaceInput): Promise<WorkspaceView> {
    const row = await Workspace.create({
      slug: input.slug,
      name: input.name,
      settings: {},
      ownerId: input.ownerId,
    });
    const view = toView(row as unknown as WorkspaceRow);
    await inTenant(view.id, () =>
      Membership.create({
        workspaceId: view.id,
        userId: input.ownerId,
        role: "owner",
      })
    );
    return view;
  },

  async memberRole(userId: string, workspaceId: string): Promise<Role | null> {
    return lookupRole(userId, workspaceId);
  },

  async assertMember(userId: string, workspaceId: string): Promise<Role> {
    const role = await lookupRole(userId, workspaceId);
    if (role === null) {
      throw new KwivaError("FORBIDDEN", "not a member of this workspace");
    }
    return role;
  },

  async update(slug: string, name: string): Promise<WorkspaceView> {
    const current = await this.bySlug(slug);
    if (current === null) {
      throw new KwivaError("NOT_FOUND", `workspace "${slug}" not found`);
    }
    return inTenant(current.id, async () => {
      const row = await Workspace.where("slug", slug).first();
      if (row === null) {
        throw new KwivaError("NOT_FOUND", `workspace "${slug}" not found`);
      }
      await row.update({ name });
      return toView({ ...(row as unknown as WorkspaceRow), name });
    });
  },
}));
