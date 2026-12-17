import { definePanelResource } from "@kwivajs/panel";

import { Ticket } from "#/app/models/ticket";

export const TicketResource = definePanelResource({
  model: Ticket,
  label: "Tickets",
  slug: "tickets",
  fields: {
    title: { read: "tickets.view", write: "tickets.update" },
  },
});
