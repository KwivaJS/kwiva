// CSS-only resizable panels (no engine).

import type { ComponentProps } from "react";

import { cn } from "../../utils";

export function ResizablePanelGroup({
  className,
  ...props
}: ComponentProps<"div">): React.ReactNode {
  return (
    <div
      data-slot="resizable-panel-group"
      className={cn(
        "flex h-full w-full data-[orientation=vertical]:flex-col",
        className
      )}
      {...props}
    />
  );
}

export function ResizablePanel({
  className,
  ...props
}: ComponentProps<"div">): React.ReactNode {
  return (
    <div
      data-slot="resizable-panel"
      className={cn("min-w-0 flex-1 overflow-auto", className)}
      {...props}
    />
  );
}

export function ResizableHandle({
  className,
  ...props
}: ComponentProps<"div">): React.ReactNode {
  return (
    <div
      data-slot="resizable-handle"
      role="separator"
      aria-orientation="vertical"
      className={cn(
        "relative flex w-px items-center justify-center bg-border after:absolute after:inset-y-0 after:w-1 hover:bg-ring",
        className
      )}
      {...props}
    />
  );
}
