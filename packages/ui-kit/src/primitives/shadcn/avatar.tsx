import type { ReactNode } from "react";
// Avatar built on plain elements (no engine needed for the reference shape).

import type { ComponentProps } from "react";

import { cn } from "../../utils";

export function Avatar({
  className,
  ...props
}: ComponentProps<"span">): ReactNode {
  return (
    <span
      data-slot="avatar"
      className={cn(
        "relative flex size-8 shrink-0 overflow-hidden rounded-full",
        className
      )}
      {...props}
    />
  );
}

export function AvatarImage({
  className,
  ...props
}: ComponentProps<"img">): ReactNode {
  return (
    <img
      data-slot="avatar-image"
      className={cn("aspect-square size-full object-cover", className)}
      {...props}
    />
  );
}

export function AvatarFallback({
  className,
  ...props
}: ComponentProps<"span">): ReactNode {
  return (
    <span
      data-slot="avatar-fallback"
      className={cn(
        "flex size-full items-center justify-center rounded-full bg-muted text-xs",
        className
      )}
      {...props}
    />
  );
}
