import { definePanelResource } from "@kwivajs/panel";

import { Ticket } from "#/modules/desk/models/ticket";

export const TicketResource = definePanelResource({
  model: Ticket,
  label: "Tickets",
  slug: "tickets",
  fields: {
    subject: { read: "tickets.read", write: "tickets.update" },
    body: { read: "tickets.read", write: "tickets.update" },
  },
});
