import { defineModel } from "@kwivajs/data";

/** Soft-deletable upload metadata; bytes live in @kwivajs/storage. */
export const Attachment = defineModel(
  (f) => ({
    id: f.id(),
    key: f.string(),
    name: f.string().default("attachment"),
    mime: f.string(),
    size: f.integer(),
    ticket: f.belongsTo("Ticket"),
    uploader: f.belongsTo("User").optional(),
    workspace: f.belongsTo("Workspace").optional(),
  }),
  {
    timestamps: true,
    softDelete: true,
    tenantField: "workspaceId",
    permission: "attachments",
    scopes: {
      forTicket: (q, ticketId: string) => q.where((f) => f.ticketId, ticketId),
    },
  }
);
