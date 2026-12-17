import type { ReactNode } from "react";
// Reference input group: icon addon + input inside one bordered control.

import type { ComponentProps } from "react";

import { cn } from "../../utils";

export function InputGroup({
  className,
  ...props
}: ComponentProps<"div">): ReactNode {
  return (
    <div
      data-slot="input-group"
      className={cn(
        "relative flex h-8 w-full min-w-0 items-center rounded-lg border border-input bg-transparent text-sm shadow-xs transition-[color,box-shadow]",
        "focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 has-aria-invalid:border-destructive",
        className
      )}
      {...props}
    />
  );
}

export function InputGroupAddon({
  className,
  ...props
}: ComponentProps<"div">): ReactNode {
  return (
    <div
      data-slot="input-group-addon"
      className={cn(
        "flex h-auto cursor-text items-center justify-center gap-2 px-2.5 py-1.5 text-muted-foreground select-none",
        className
      )}
      {...props}
    />
  );
}
