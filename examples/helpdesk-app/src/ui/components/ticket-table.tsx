import { Link } from "@kwivajs/ui";
import { Inbox } from "lucide-react";
import type { ReactNode } from "react";

import type { TicketView } from "#/app/contracts";
import { formatDate, shortId } from "#/ui/lib/format";
import { EmptyState } from "./empty-state";
import { PriorityBadge } from "./priority-badge";
import { StatusBadge } from "./status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table";

/** Responsive ticket list: a table on desktop, stacked cards on mobile. */
export function TicketTable({
  slug,
  tickets,
  emptyTitle = "No tickets yet",
  emptyDescription = "New tickets will show up here as soon as they are created.",
  emptyAction,
}: {
  slug: string;
  tickets: readonly TicketView[];
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
}) {
  if (tickets.length === 0) {
    return (
      <EmptyState
        icon={Inbox}
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  return (
    <>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ticket</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Assignee</TableHead>
              <TableHead className="text-right">Updated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tickets.map((ticket) => (
              <TableRow key={ticket.id}>
                <TableCell className="max-w-80">
                  <Link
                    to={`/w/${slug}/tickets/${ticket.id}`}
                    className="block truncate font-medium hover:underline"
                  >
                    {ticket.subject}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    #{shortId(ticket.id)} · requester{" "}
                    {shortId(ticket.requesterId)}
                  </span>
                </TableCell>
                <TableCell>
                  <StatusBadge status={ticket.status} />
                </TableCell>
                <TableCell>
                  <PriorityBadge priority={ticket.priority} />
                </TableCell>
                <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
                  {ticket.assigneeId === null
                    ? "Unassigned"
                    : shortId(ticket.assigneeId)}
                </TableCell>
                <TableCell className="text-right text-xs whitespace-nowrap text-muted-foreground">
                  {formatDate(ticket.updatedAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <ul className="divide-y md:hidden">
        {tickets.map((ticket) => (
          <li key={ticket.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
            <Link
              to={`/w/${slug}/tickets/${ticket.id}`}
              className="block font-medium hover:underline"
            >
              {ticket.subject}
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={ticket.status} />
              <PriorityBadge priority={ticket.priority} />
              <span className="ml-auto text-xs text-muted-foreground">
                {formatDate(ticket.updatedAt)}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
