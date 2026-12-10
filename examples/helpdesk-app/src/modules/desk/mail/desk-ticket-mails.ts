// Desk* mailables — app-level thin adapters over the shared Ticket*Mail
// templates. They translate wire `TicketView` values into notice data and
// delegate every dispatch method; no HTML lives here.
//
// All rendered strings pass through `mailData` in the Ticket*Mail templates,
// so user-supplied subjects/bodies cannot inject markup.

import type { TicketStatus, TicketView } from "#/app/contracts";
import { mapMail } from "./adapter";
import {
  TicketAssignedMail,
  type TicketAssignedNotice,
} from "./ticket-assigned-mail";
import {
  TicketCreatedMail,
  type TicketCreatedNotice,
} from "./ticket-created-mail";
import {
  TicketDigestMail,
  type TicketDigestNotice,
} from "./ticket-digest-mail";

const ticketUrl = (id: string): string =>
  `https://helpdesk.local/tickets/${id}`;
const mailbox = (userId: string): string => `${userId}@helpdesk.local`;

function createdNotice(ticket: TicketView): TicketCreatedNotice {
  return {
    id: ticket.id,
    subject: ticket.subject,
    body: ticket.body,
    requesterEmail: mailbox(ticket.requesterId),
    url: ticketUrl(ticket.id),
  };
}

function assignedNotice(ticket: TicketView): TicketAssignedNotice {
  return {
    id: ticket.id,
    subject: ticket.subject,
    assigneeEmail: mailbox(ticket.assigneeId ?? ticket.requesterId),
    status: ticket.status,
    note: "",
    url: ticketUrl(ticket.id),
  };
}

function digestNotice(
  workspaceId: string,
  tickets: ReadonlyArray<TicketView>
): TicketDigestNotice {
  const count = (status: TicketStatus): number =>
    tickets.filter((ticket) => ticket.status === status).length;
  return {
    workspaceId,
    email: "",
    total: tickets.length,
    open: count("open"),
    pending: count("pending"),
    resolved: count("resolved"),
    closed: count("closed"),
    tickets: tickets.map((ticket) => ({
      id: ticket.id,
      subject: ticket.subject,
      status: ticket.status,
    })),
  };
}

export const DeskTicketCreatedMail = mapMail(
  TicketCreatedMail,
  ({ ticket }: { ticket: TicketView }) => createdNotice(ticket)
);

export const DeskTicketAssignedMail = mapMail(
  TicketAssignedMail,
  ({ ticket }: { ticket: TicketView }) => assignedNotice(ticket)
);

export const DeskTicketDigestMail = mapMail(
  TicketDigestMail,
  ({ workspaceId, tickets }: { workspaceId: string; tickets: TicketView[] }) =>
    digestNotice(workspaceId, tickets)
);
