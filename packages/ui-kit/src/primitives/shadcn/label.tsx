import type { ReactNode } from "react";
// Reference label.

import type { ComponentProps } from "react";

import { cn } from "../../utils";

export function Label({
  className,
  ...props
}: ComponentProps<"label">): ReactNode {
  return (
    <label
      data-slot="label"
      className={cn(
        "flex items-center gap-2 text-sm leading-none font-medium select-none",
        className
      )}
      {...props}
    />
  );
}
