import { defineMail } from "@kwiva/mail";

import type { TicketView } from "../contracts";

/** Raw HTML/text mailables (no markdown assumption in mail bodies). */
export const DeskTicketCreatedMail = defineMail<string, { ticket: TicketView }>(
  {
    to: (email) => email,
    subject: (data) => `[helpdesk] New ticket: ${data.ticket.subject}`,
    render: (data) =>
      `Ticket ${data.ticket.id} was opened: ${data.ticket.subject}\n${data.ticket.body}`,
    html: (data) =>
      `<p>New ticket <strong>${data.ticket.subject}</strong> (#${data.ticket.id}).</p><p>${data.ticket.body}</p>`,
  }
);

export const DeskTicketAssignedMail = defineMail<
  string,
  { ticket: TicketView }
>({
  to: (email) => email,
  subject: (data) => `[helpdesk] Assigned to you: ${data.ticket.subject}`,
  render: (data) =>
    `You were assigned ticket ${data.ticket.id}: ${data.ticket.subject}`,
  html: (data) =>
    `<p>You were assigned <strong>${data.ticket.subject}</strong> (#${data.ticket.id}).</p>`,
});

export const DeskTicketDigestMail = defineMail<
  string,
  { workspaceId: string; tickets: TicketView[] }
>({
  to: (email) => email,
  subject: () => "[helpdesk] Daily ticket digest",
  render: (data) =>
    `${data.tickets.length} open tickets in workspace ${data.workspaceId}:\n` +
    data.tickets.map((ticket) => `- ${ticket.subject}`).join("\n"),
  html: (data) =>
    `<p>${data.tickets.length} open tickets in ${data.workspaceId}:</p><ul>` +
    data.tickets.map((ticket) => `<li>${ticket.subject}</li>`).join("") +
    "</ul>",
});
