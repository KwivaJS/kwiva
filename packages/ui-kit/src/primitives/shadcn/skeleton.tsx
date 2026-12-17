import type { ReactNode } from "react";
// Reference skeleton.

import type { ComponentProps } from "react";

import { cn } from "../../utils";

export function Skeleton({
  className,
  ...props
}: ComponentProps<"div">): ReactNode {
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse rounded-md bg-muted", className)}
      {...props}
    />
  );
}
