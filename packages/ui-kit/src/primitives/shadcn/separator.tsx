import type { ReactNode } from "react";
// Reference separator over Base UI.

import { cn } from "../../utils";
import { BaseSeparator } from "../base-ui";

export function Separator({
  className,
  orientation = "horizontal",
  ...props
}: BaseSeparator.Props): ReactNode {
  return (
    <BaseSeparator
      data-slot="separator"
      orientation={orientation}
      className={cn(
        "shrink-0 bg-border",
        orientation === "horizontal" ? "h-px w-full" : "h-full w-px",
        className
      )}
      {...props}
    />
  );
}
