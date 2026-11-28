import { defineModel, registerModel } from "@kwiva/data";

/**
 * Core desk record: tenant-scoped, soft-deletable and Postgres-FTS indexed.
 * `inWorkspace` composes with the status/priority scopes in services and MCP
 * tools. REST routes stay on (the default) for the auto-generated surface.
 */
export const Ticket = defineModel(
  (f) => ({
    id: f.id(),
    workspaceId: f.uuid(),
    subject: f.string(),
    body: f.text(),
    status: f.enum("open", "pending", "resolved", "closed").default("open"),
    priority: f.enum("low", "normal", "high", "urgent").default("normal"),
    requesterId: f.uuid(),
    assigneeId: f.uuid().optional(),
    workspace: f.belongsTo("Workspace"),
    requester: f.belongsTo("User"),
    assignee: f.belongsTo("User").optional(),
  }),
  {
    timestamps: true,
    softDelete: true,
    tenantField: "workspaceId",
    permission: "tickets",
    indexes: [{ columns: ["workspace_id", "status"] }],
    search: {
      fields: [
        { field: "subject", weight: "A" },
        { field: "body", weight: "B" },
      ],
      language: "english",
    },
    scopes: {
      open: (q) => q.where((f) => f.status, "open"),
      pending: (q) => q.where((f) => f.status, "pending"),
      resolved: (q) => q.where((f) => f.status, "resolved"),
      high: (q) => q.where((f) => f.priority, "high"),
      inWorkspace: (q, workspaceId: string) =>
        q.where((f) => f.workspaceId, workspaceId),
    },
  }
);

registerModel("Ticket", Ticket as never);
