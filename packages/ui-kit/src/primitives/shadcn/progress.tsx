import type { ReactNode } from "react";
// Reference progress over Base UI.

import { cn } from "../../utils";
import { BaseProgress } from "../base-ui";

export function Progress({
  className,
  value = 0,
  ...props
}: BaseProgress.Root.Props): ReactNode {
  return (
    <BaseProgress.Root
      value={value}
      className={cn(
        "relative h-1.5 w-full overflow-hidden rounded-full bg-muted",
        className
      )}
      {...props}
    >
      <BaseProgress.Track className="size-full">
        <BaseProgress.Indicator className="h-full rounded-full bg-primary transition-all" />
      </BaseProgress.Track>
    </BaseProgress.Root>
  );
}
