import { defineMail, renderString } from "@kwiva/mail";

import { mailData } from "./html";

export type TicketDigestNotice = {
  workspaceId: string;
  email: string;
  total: number;
  open: number;
  pending: number;
  resolved: number;
  closed: number;
};

export const TICKET_DIGEST_TEXT =
  "Help desk digest for {{ workspaceId }}\n\ntotal: {{ total }}\nopen: {{ open }}\npending: {{ pending }}\nresolved: {{ resolved }}\nclosed: {{ closed }}\n";

const HTML = [
  '<div style="font-family:Arial,sans-serif;font-size:14px;color:#222">',
  "<h2>Help desk digest</h2>",
  "<p>Workspace <strong>{{ workspaceId }}</strong></p>",
  '<table cellpadding="6" cellspacing="0" style="border-collapse:collapse">',
  "<tr><td><strong>Total</strong></td><td>{{ total }}</td></tr>",
  "<tr><td>Open</td><td>{{ open }}</td></tr>",
  "<tr><td>Pending</td><td>{{ pending }}</td></tr>",
  "<tr><td>Resolved</td><td>{{ resolved }}</td></tr>",
  "<tr><td>Closed</td><td>{{ closed }}</td></tr>",
  "</table>",
  "</div>",
].join("\n");

// TicketDigestMail — sent by SendDigestJob; numbers are passed through
// untouched by `mailData`, strings are escaped as in the other mailables.
export const TicketDigestMail = defineMail<string, TicketDigestNotice>({
  to: (recipient) => recipient,
  from: { address: "digest@helpdesk.local", name: "Kwiva Help Desk" },
  subject: (data) => `Help desk digest (${String(data.open)} open)`,
  render: (data) => renderString(TICKET_DIGEST_TEXT, data),
  html: (data) => renderString(HTML, mailData(data)),
});
