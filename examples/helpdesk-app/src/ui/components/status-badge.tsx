import type { TicketStatus } from "#/app/contracts";
import { cn } from "#/ui/lib/utils";
import { Badge } from "./ui/badge";

const STATUS: Record<
  TicketStatus,
  { label: string; badge: string; dot: string }
> = {
  open: {
    label: "Open",
    badge: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400",
    dot: "bg-blue-500",
  },
  pending: {
    label: "Pending",
    badge:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
    dot: "bg-amber-500",
  },
  resolved: {
    label: "Resolved",
    badge:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
    dot: "bg-emerald-500",
  },
  closed: {
    label: "Closed",
    badge: "border-border bg-muted text-muted-foreground",
    dot: "bg-muted-foreground",
  },
};

/** Status pill with a colored dot, shared by tables, detail and header. */
export function StatusBadge({ status }: { status: TicketStatus }) {
  const value = STATUS[status];
  return (
    <Badge variant="outline" className={cn("gap-1.5 font-medium", value.badge)}>
      <span className={cn("size-1.5 rounded-full", value.dot)} />
      {value.label}
    </Badge>
  );
}

/** Status styles re-exported for stat cards that need the same colors. */
export const statusStyles = STATUS;
