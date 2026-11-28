import { defineModel, registerModel } from "@kwiva/data";

/**
 * Ticket discussion. Tenancy is inherited from the parent ticket relation:
 * `workspaceId` is the FK alias of `workspace` and is optional so callers can
 * scope through `Ticket` instead; `.tenant(id)` still stamps it on write.
 */
export const Comment = defineModel(
  (f) => ({
    id: f.id(),
    ticketId: f.uuid(),
    userId: f.uuid(),
    body: f.text(),
    ticket: f.belongsTo("Ticket"),
    user: f.belongsTo("User"),
    workspace: f.belongsTo("Workspace").optional(),
  }),
  {
    timestamps: true,
    tenantField: "workspaceId",
    permission: "comments",
    scopes: {
      forTicket: (q, ticketId: string) => q.where((f) => f.ticketId, ticketId),
    },
  }
);

registerModel("Comment", Comment as never);
