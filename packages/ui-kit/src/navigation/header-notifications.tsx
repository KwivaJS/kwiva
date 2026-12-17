// Reference notification dropdown: w-88, 420px scroll, hover actions.

import type { ReactNode } from "react";

import { Icon } from "../icons";
import { Button } from "../primitives/shadcn/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../primitives/shadcn/dropdown-menu";
import { ScrollArea } from "../primitives/shadcn/scroll-area";
import { cn } from "../utils";

export interface NotificationItem {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly time: string;
  readonly unread?: boolean;
  readonly icon?: string;
  readonly accent?:
    "blue" | "emerald" | "amber" | "rose" | "violet" | "neutral";
  readonly actions?: ReactNode;
}

const ACCENT: Record<string, string> = {
  blue: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  emerald: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  amber: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  rose: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  violet: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  neutral: "bg-muted text-muted-foreground",
};

export function HeaderNotifications({
  items,
  onMarkRead,
  onRemove,
  onViewAll,
}: {
  readonly items: readonly NotificationItem[];
  readonly onMarkRead?: (id: string) => void;
  readonly onRemove?: (id: string) => void;
  readonly onViewAll?: () => void;
}): ReactNode {
  const unread = items.some((item) => item.unread);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="relative size-8"
            aria-label="Notifications"
          >
            <Icon name="bell" />
            {unread && (
              <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-primary" />
            )}
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-88 p-0" sideOffset={6}>
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-3 py-2.5 text-sm font-semibold">
            Notifications
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator className="m-0" />
        <ScrollArea className="h-[420px]">
          <div className="divide-y">
            {items.map((item) => (
              <div
                key={item.id}
                className="group relative flex gap-3 px-3 py-3 hover:bg-muted/50"
              >
                <span
                  className={cn(
                    "mt-2 size-1.5 shrink-0 rounded-full",
                    item.unread ? "bg-primary" : "bg-transparent"
                  )}
                />
                <div
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-full",
                    ACCENT[item.accent ?? "neutral"]
                  )}
                >
                  <Icon name={item.icon ?? "bell"} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm leading-snug font-medium">
                    {item.title}
                  </p>
                  {item.description !== undefined && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {item.description}
                    </p>
                  )}
                  {item.actions}
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    {item.time}
                  </p>
                </div>
                {item.unread && (
                  <div className="absolute top-2 right-2 hidden items-center gap-1 rounded-md border bg-background p-0.5 shadow-sm group-hover:flex">
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Mark as read"
                      onClick={() => onMarkRead?.(item.id)}
                    >
                      <Icon name="check" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Remove"
                      onClick={() => onRemove?.(item.id)}
                    >
                      <Icon name="x" />
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </ScrollArea>
        <DropdownMenuSeparator className="m-0" />
        <DropdownMenuGroup>
          <DropdownMenuItem
            className="justify-center gap-1.5 py-2.5 text-sm font-medium"
            onClick={onViewAll}
          >
            View all notifications
            <Icon name="chevron-right" />
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
