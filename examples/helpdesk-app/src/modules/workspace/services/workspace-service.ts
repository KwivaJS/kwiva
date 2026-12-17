import { defineService, KwivaError } from "@kwivajs/core";
import { transaction } from "@kwivajs/data";

import type {
  RegisterWorkspaceInput,
  Role,
  WorkspaceView,
} from "#/app/contracts";
import { Membership } from "#/modules/workspace/models/membership";
import { Workspace } from "#/modules/workspace/models/workspace";
import { inTenant } from "#/modules/desk/services/scope";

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
  listForUser(userId: string): Promise<WorkspaceView[]>;
  register(input: RegisterWorkspaceInput): Promise<WorkspaceView>;
  memberRole(userId: string, workspaceId: string): Promise<Role | null>;
  resolveForUser(
    userId: string,
    slug: string
  ): Promise<{ workspace: WorkspaceView; role: Role } | null>;
  assertMember(userId: string, workspaceId: string): Promise<Role>;
  update(slug: string, name: string): Promise<WorkspaceView>;
}>(() => ({
  async bySlug(slug: string): Promise<WorkspaceView | null> {
    const row = await Workspace.where("slug", slug).first();
    return row === null ? null : toView(row as unknown as WorkspaceRow);
  },

  async listForUser(userId: string): Promise<WorkspaceView[]> {
    const memberships = await Membership.where("user_id", userId).get();
    const ids = [
      ...new Set(
        memberships
          .map(
            (row) => (row as unknown as { workspaceId?: unknown }).workspaceId
          )
          .filter((id): id is string => typeof id === "string" && id !== "")
      ),
    ];
    if (ids.length === 0) return [];
    const rows = await Workspace.whereIn("id", ids)
      .orderBy("name", "asc")
      .get();
    return rows.map((row) => toView(row as unknown as WorkspaceRow));
  },

  async register(input: RegisterWorkspaceInput): Promise<WorkspaceView> {
    const slug = input.slug.trim().toLowerCase();
    const name = input.name.trim();
    if (slug === "" || name === "") {
      throw new KwivaError(
        "VALIDATION",
        "workspace name and slug are required"
      );
    }
    return transaction(async () => {
      const existing = await Workspace.where("slug", slug).first();
      if (existing !== null) {
        throw new KwivaError("CONFLICT", `workspace "${slug}" already exists`, {
          fields: { slug: ["taken"] },
        });
      }
      const row = await Workspace.create({
        slug,
        name,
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
    });
  },

  async memberRole(userId: string, workspaceId: string): Promise<Role | null> {
    return lookupRole(userId, workspaceId);
  },

  async resolveForUser(
    userId: string,
    slug: string
  ): Promise<{ workspace: WorkspaceView; role: Role } | null> {
    const workspace = await this.bySlug(slug);
    if (workspace === null) return null;
    const role = await lookupRole(userId, workspace.id);
    return role === null ? null : { workspace, role };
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
