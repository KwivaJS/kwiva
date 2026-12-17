import type { ReactNode } from "react";
// Reference checkbox over Base UI.

import { Icon } from "../../icons";
import { cn } from "../../utils";
import { BaseCheckbox } from "../base-ui";

export function Checkbox({
  className,
  ...props
}: BaseCheckbox.Root.Props): ReactNode {
  return (
    <BaseCheckbox.Root
      data-slot="checkbox"
      className={cn(
        "peer size-4 shrink-0 rounded-[4px] border border-input outline-none transition-shadow",
        "data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
        "disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive",
        className
      )}
      {...props}
    >
      <BaseCheckbox.Indicator className="flex items-center justify-center text-current">
        <Icon name="check" size={12} weight="bold" />
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );
}
