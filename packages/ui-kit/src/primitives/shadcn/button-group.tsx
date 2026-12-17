// Segmented button group.

import type { ComponentProps } from "react";

import { cn } from "../../utils";

export function ButtonGroup({
  className,
  ...props
}: ComponentProps<"div">): React.ReactNode {
  return (
    <div
      data-slot="button-group"
      role="group"
      className={cn(
        "inline-flex items-center [&>*]:rounded-none [&>*:first-child]:rounded-l-lg [&>*:last-child]:rounded-r-lg [&>*+*]:border-l-0",
        className
      )}
      {...props}
    />
  );
}
