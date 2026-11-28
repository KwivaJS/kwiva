import { defineModel, registerModel } from "@kwiva/data";

/** Workspace-local label; joined to tickets through the TicketTag pivot. */
export const Tag = defineModel(
  (f) => ({
    id: f.id(),
    workspaceId: f.uuid(),
    name: f.string(),
    workspace: f.belongsTo("Workspace"),
  }),
  {
    timestamps: true,
    tenantField: "workspaceId",
    permission: "tags",
    uniques: [["workspace_id", "name"]],
    scopes: {
      inWorkspace: (q, workspaceId: string) =>
        q.where((f) => f.workspaceId, workspaceId),
    },
  }
);

registerModel("Tag", Tag as never);
