// Stacked avatar group.

import type { ComponentProps } from "react";

import { cn } from "../../utils";

export function AvatarGroup({
  className,
  ...props
}: ComponentProps<"div">): React.ReactNode {
  return (
    <div
      data-slot="avatar-group"
      className={cn(
        "flex -space-x-2 *:data-[slot=avatar]:ring-2 *:data-[slot=avatar]:ring-background",
        className
      )}
      {...props}
    />
  );
}
