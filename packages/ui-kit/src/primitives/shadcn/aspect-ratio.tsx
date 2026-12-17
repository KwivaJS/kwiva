// Aspect ratio without an engine.

import type { ComponentProps } from "react";

import { cn } from "../../utils";

export function AspectRatio({
  ratio = 1,
  className,
  ...props
}: ComponentProps<"div"> & { readonly ratio?: number }): React.ReactNode {
  return (
    <div
      data-slot="aspect-ratio"
      style={{ aspectRatio: String(ratio) }}
      className={cn("w-full", className)}
      {...props}
    />
  );
}
