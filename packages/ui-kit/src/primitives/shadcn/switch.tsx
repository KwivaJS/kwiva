import type { ReactNode } from "react";
// Reference switch over Base UI.

import { cn } from "../../utils";
import { BaseSwitch } from "../base-ui";

export function Switch({
  className,
  ...props
}: BaseSwitch.Root.Props): ReactNode {
  return (
    <BaseSwitch.Root
      data-slot="switch"
      className={cn(
        "peer inline-flex h-[1.15rem] w-8 shrink-0 items-center rounded-full border border-transparent transition-all outline-none",
        "data-checked:bg-primary data-unchecked:bg-input",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <BaseSwitch.Thumb
        data-slot="switch-thumb"
        className={cn(
          "pointer-events-none block size-4 rounded-full bg-background ring-0 transition-transform",
          "data-checked:translate-x-[calc(100%-2px)] data-unchecked:translate-x-0"
        )}
      />
    </BaseSwitch.Root>
  );
}
