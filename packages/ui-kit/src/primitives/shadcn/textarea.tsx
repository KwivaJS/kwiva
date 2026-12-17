import type { ReactNode } from "react";
// Reference textarea.

import type { ComponentProps } from "react";

import { cn } from "../../utils";

export function Textarea({
  className,
  ...props
}: ComponentProps<"textarea">): ReactNode {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none transition-[color,box-shadow]",
        "placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
        "aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
        className
      )}
      {...props}
    />
  );
}
