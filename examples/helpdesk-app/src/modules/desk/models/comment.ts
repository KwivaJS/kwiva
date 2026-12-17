import { currentTenant } from "@kwivajs/core";
import { defineModel } from "@kwivajs/data";

/**
 * Ticket discussion. Tenancy is inherited from the parent ticket relation:
 * `workspaceId` is the FK alias of `workspace` and is optional so callers can
 * scope through `Ticket` instead; `.tenant(id)` still stamps it on write.
 */
export const Comment = defineModel(
  (f) => ({
    id: f.id(),
    body: f.text(),
    ticket: f.belongsTo("Ticket"),
    user: f.belongsTo("User"),
    workspace: f.belongsTo("Workspace").optional(),
  }),
  {
    timestamps: true,
    tenantField: "workspaceId",
    permission: "comments",
    search: {
      fields: [{ field: "body", weight: "A" }],
      language: "english",
    },
    globalScopes: [
      (q) => {
        const tenantId = currentTenant()?.tenantId;
        return tenantId === undefined
          ? q
          : q.where((f) => f.workspaceId, tenantId);
      },
    ],
    scopes: {
      forTicket: (q, ticketId: string) => q.where((f) => f.ticketId, ticketId),
    },
  }
);
