import { Link } from "@kwiva/ui";

import type { TicketPriority, TicketStatus } from "../../app/contracts";

// TicketRow — presentational list item. No data access: the page `load`
// supplies a plain wire ticket and this component only formats it.
export function TicketRow({
  slug,
  id,
  subject,
  status,
  priority,
  assigneeId,
}: {
  slug: string;
  id: string;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  assigneeId: string | null;
}) {
  return (
    <li className="ticket-row" data-status={status} data-priority={priority}>
      <Link to={`/w/${slug}/tickets/${id}`}>{subject}</Link>
      <span className="ticket-row__badge">{status}</span>
      <span className="ticket-row__badge">{priority}</span>
      <span className="ticket-row__assignee">
        {assigneeId === null ? "Unassigned" : assigneeId}
      </span>
    </li>
  );
}
