import { escapeHtml } from "@kwiva/core";
import { defineMail, renderString } from "@kwiva/mail";

import { mailData } from "./html";

/** One row of the digest — subjects/statuses arrive as untrusted wire text. */
export type TicketDigestRow = {
  readonly id: string;
  readonly subject: string;
  readonly status: string;
};

export type TicketDigestNotice = {
  workspaceId: string;
  email: string;
  total: number;
  open: number;
  pending: number;
  resolved: number;
  closed: number;
  /** Optional ticket rows; counts alone render the summarized digest. */
  tickets?: ReadonlyArray<TicketDigestRow>;
};

export const TICKET_DIGEST_TEXT =
  "Help desk digest for {{ workspaceId }}\n\ntotal: {{ total }}\nopen: {{ open }}\npending: {{ pending }}\nresolved: {{ resolved }}\nclosed: {{ closed }}\n{{ rows }}\n";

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
  "{{ rows }}",
  "</div>",
].join("\n");

/** Escape every value before it enters HTML; rows are built from escaped parts. */
function digestRows(tickets: ReadonlyArray<TicketDigestRow>): string {
  if (tickets.length === 0) return "";
  const items = tickets
    .map(
      (ticket) =>
        `<li><strong>${escapeHtml(ticket.subject)}</strong> ` +
        `<span>(${escapeHtml(ticket.status)})</span> ` +
        `<small>${escapeHtml(ticket.id)}</small></li>`
    )
    .join("");
  return `<h3>Open tickets</h3><ul>${items}</ul>`;
}

function digestTextRows(tickets: ReadonlyArray<TicketDigestRow>): string {
  if (tickets.length === 0) return "";
  return tickets
    .map((ticket) => `- ${ticket.subject} (${ticket.status})`)
    .join("\n");
}

/** Scalars go through `mailData` (escaping); pre-escaped rows are added last. */
function digestData(data: TicketDigestNotice): Record<string, unknown> {
  return {
    ...mailData({
      workspaceId: data.workspaceId,
      email: data.email,
      total: data.total,
      open: data.open,
      pending: data.pending,
      resolved: data.resolved,
      closed: data.closed,
    }),
    rows: digestRows(data.tickets ?? []),
  };
}

// TicketDigestMail — the single digest template (counts + ticket rows).
export const TicketDigestMail = defineMail<string, TicketDigestNotice>({
  to: (recipient) => recipient,
  from: { address: "digest@helpdesk.local", name: "Kwiva Help Desk" },
  subject: (data) => `Help desk digest (${String(data.open)} open)`,
  render: (data) =>
    renderString(TICKET_DIGEST_TEXT, {
      ...data,
      rows: digestTextRows(data.tickets ?? []),
    }),
  html: (data) => renderString(HTML, digestData(data)),
});
