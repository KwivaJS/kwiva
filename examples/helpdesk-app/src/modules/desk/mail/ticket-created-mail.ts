import { defineMail, renderString } from "@kwivajs/mail";

import { mailData } from "./html";

// Data is a type alias so it satisfies `defineMail`'s record bound.
export type TicketCreatedNotice = {
  id: string;
  subject: string;
  body: string;
  requesterEmail: string;
  url: string;
};

export const TICKET_CREATED_TEXT =
  "A new support ticket was opened.\n\nsubject: {{ subject }}\nrequester: {{ requesterEmail }}\nid: {{ id }}\nopen: {{ url }}\n\n{{ body }}\n";

const HTML = [
  '<div style="font-family:Arial,sans-serif;font-size:14px;color:#222">',
  "<h2>New support ticket</h2>",
  '<p style="margin:0 0 12px"><strong>{{ subject }}</strong></p>',
  '<p style="margin:0 0 12px;white-space:pre-wrap">{{ body }}</p>',
  '<table cellpadding="6" cellspacing="0" style="border-collapse:collapse">',
  "<tr><td><strong>ID</strong></td><td>{{ id }}</td></tr>",
  "<tr><td><strong>Requester</strong></td><td>{{ requesterEmail }}</td></tr>",
  "</table>",
  '<p><a href="{{ url }}">Open ticket</a></p>',
  "</div>",
].join("\n");

// TicketCreatedMail — raw HTML alternative, no markdown. Dispatch is
// `TicketCreatedMail.to(recipient).send(data)`.
export const TicketCreatedMail = defineMail<string, TicketCreatedNotice>({
  to: (recipient) => recipient,
  from: { address: "tickets@helpdesk.local", name: "Kwiva Help Desk" },
  subject: (data) => `New ticket: ${data.subject}`,
  render: (data) => renderString(TICKET_CREATED_TEXT, data),
  html: (data) => renderString(HTML, mailData(data)),
});
