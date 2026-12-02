import { Link } from "@kwiva/ui";

import type { TicketPriority, TicketStatus } from "../../app/contracts";
import { cn } from "../lib/utils";
import { Badge } from "./ui/badge";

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
    <li
      className={cn("ticket-row", "flex flex-wrap items-center gap-3 p-3")}
      data-status={status}
      data-priority={priority}
    >
      <Link
        to={`/w/${slug}/tickets/${id}`}
        className="font-medium text-accent hover:underline"
      >
        {subject}
      </Link>
      <Badge className="ticket-row__badge">{status}</Badge>
      <Badge className="ticket-row__badge" variant="secondary">
        {priority}
      </Badge>
      <span
        className={cn("ticket-row__assignee", "ml-auto text-xs text-muted")}
      >
        {assigneeId === null ? "Unassigned" : assigneeId}
      </span>
    </li>
  );
}
