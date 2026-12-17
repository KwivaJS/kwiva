import { defineMail, renderString } from "@kwivajs/mail";

import { mailData } from "./html";

export type TicketAssignedNotice = {
  id: string;
  subject: string;
  assigneeEmail: string;
  status: string;
  note?: string;
  url: string;
};

export const TICKET_ASSIGNED_TEXT =
  "Ticket {{ id }} was updated.\n\nsubject: {{ subject }}\nstatus: {{ status }}\nassignee: {{ assigneeEmail }}\nopen: {{ url }}\n\n{{ note }}\n";

const HTML = [
  '<div style="font-family:Arial,sans-serif;font-size:14px;color:#222">',
  "<h2>Ticket update</h2>",
  '<p style="margin:0 0 12px"><strong>{{ subject }}</strong></p>',
  '<table cellpadding="6" cellspacing="0" style="border-collapse:collapse">',
  "<tr><td><strong>Ticket</strong></td><td>{{ id }}</td></tr>",
  "<tr><td><strong>Status</strong></td><td>{{ status }}</td></tr>",
  "<tr><td><strong>Assignee</strong></td><td>{{ assigneeEmail }}</td></tr>",
  "</table>",
  '<p style="white-space:pre-wrap">{{ note }}</p>',
  '<p><a href="{{ url }}">Open ticket</a></p>',
  "</div>",
].join("\n");

// TicketAssignedMail — used for assignment, status changes and comment
// notices; each caller supplies the human-readable `note`.
export const TicketAssignedMail = defineMail<string, TicketAssignedNotice>({
  to: (recipient) => recipient,
  from: { address: "tickets@helpdesk.local", name: "Kwiva Help Desk" },
  subject: (data) => `Ticket update: ${data.subject}`,
  render: (data) => renderString(TICKET_ASSIGNED_TEXT, data),
  html: (data) => renderString(HTML, mailData(data)),
});
