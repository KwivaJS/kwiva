import type { TicketPriority } from "#/app/contracts";
import { cn } from "#/ui/lib/utils";
import { Badge } from "./ui/badge";

const PRIORITY: Record<TicketPriority, { label: string; badge: string }> = {
  low: {
    label: "Low",
    badge: "border-border bg-muted text-muted-foreground",
  },
  normal: {
    label: "Normal",
    badge: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400",
  },
  high: {
    label: "High",
    badge:
      "border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-400",
  },
  urgent: {
    label: "Urgent",
    badge: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400",
  },
};

/** Priority pill; urgent/high carry the warm colors from the reference. */
export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  const value = PRIORITY[priority];
  return (
    <Badge variant="outline" className={cn("font-medium", value.badge)}>
      {value.label}
    </Badge>
  );
}

/** Bar color used by the priority breakdown card. */
export const priorityBarClass: Record<TicketPriority, string> = {
  low: "bg-muted-foreground",
  normal: "bg-sky-500",
  high: "bg-orange-500",
  urgent: "bg-red-500",
};
