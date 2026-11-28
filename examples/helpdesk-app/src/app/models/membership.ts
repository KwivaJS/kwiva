import { defineModel, registerModel } from "@kwiva/data";

/** Workspace ↔ User membership; `role` drives the workspace permission gate. */
export const Membership = defineModel(
  (f) => ({
    id: f.id(),
    workspaceId: f.uuid(),
    userId: f.uuid(),
    role: f.enum("owner", "agent", "viewer").default("viewer"),
    workspace: f.belongsTo("Workspace"),
    user: f.belongsTo("User"),
  }),
  {
    timestamps: true,
    permission: "memberships",
    uniques: [["workspace_id", "user_id"]],
    scopes: {
      inWorkspace: (q, workspaceId: string) =>
        q.where((f) => f.workspaceId, workspaceId),
      withRole: (q, role: "owner" | "agent" | "viewer") =>
        q.where((f) => f.role, role),
    },
  }
);

registerModel("Membership", Membership as never);
