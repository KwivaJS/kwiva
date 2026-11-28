import { defineModel, registerModel } from "@kwiva/data";

/**
 * Pivot between tickets and tags. REST is off: the auto routes would collide
 * with the nested `/tickets/:id/tags` surface, and tags are managed by the
 * ticket service.
 */
export const TicketTag = defineModel(
  (f) => ({
    id: f.id(),
    ticketId: f.uuid(),
    tagId: f.uuid(),
    ticket: f.belongsTo("Ticket"),
    tag: f.belongsTo("Tag"),
  }),
  {
    routes: false,
    uniques: [["ticket_id", "tag_id"]],
  }
);

registerModel("TicketTag", TicketTag as never);
