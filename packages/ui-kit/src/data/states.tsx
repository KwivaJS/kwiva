// Designed empty, error and loading states.

import type { ReactNode } from "react";

import { Icon } from "../icons";
import { Button } from "../primitives/shadcn/button";
import { Skeleton } from "../primitives/shadcn/skeleton";
import { cn } from "../utils";

export function EmptyState({
  title,
  description,
  icon = "tray",
  action,
  className,
}: {
  readonly title: string;
  readonly description?: string;
  readonly icon?: string;
  readonly action?: ReactNode;
  readonly className?: string;
}): ReactNode {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed p-10 text-center",
        className
      )}
    >
      <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon name={icon} size={20} />
      </div>
      <h3 className="mt-3 text-sm font-medium">{title}</h3>
      {description !== undefined && (
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          {description}
        </p>
      )}
      {action !== undefined && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  description,
  onRetry,
}: {
  readonly title?: string;
  readonly description?: string;
  readonly onRetry?: () => void;
}): ReactNode {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-xl border border-destructive/30 bg-destructive/5 p-10 text-center"
    >
      <div className="flex size-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <Icon name="warning" size={20} />
      </div>
      <h3 className="mt-3 text-sm font-medium">{title}</h3>
      {description !== undefined && (
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          {description}
        </p>
      )}
      {onRetry !== undefined && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function LoadingState({
  rows = 4,
  label = "Loading",
}: {
  readonly rows?: number;
  readonly label?: string;
}): ReactNode {
  return (
    <div aria-busy="true" aria-label={label} className="flex flex-col gap-2">
      {Array.from({ length: rows }).map((_item, index) => (
        <Skeleton key={index} className="h-10 w-full" />
      ))}
    </div>
  );
}

export function SkeletonTable({
  rows = 5,
  columns = 5,
}: {
  readonly rows?: number;
  readonly columns?: number;
}): ReactNode {
  return (
    <div
      aria-busy="true"
      aria-label="Loading table"
      className="overflow-hidden rounded-xl border"
    >
      <div className="flex gap-4 border-b bg-muted/40 p-3">
        {Array.from({ length: columns }).map((_item, index) => (
          <Skeleton key={index} className="h-4 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_item, row) => (
        <div key={row} className="flex gap-4 border-b p-3 last:border-0">
          {Array.from({ length: columns }).map((_column, index) => (
            <Skeleton key={index} className="h-4 flex-1" />
          ))}
        </div>
      ))}
    </div>
  );
}
