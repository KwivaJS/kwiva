// Reference radio group over Base UI.

import { cn } from "../../utils";
import { BaseRadio, BaseRadioGroup } from "../base-ui";

export function RadioGroup({
  className,
  ...props
}: BaseRadioGroup.Props): React.ReactNode {
  return (
    <BaseRadioGroup
      data-slot="radio-group"
      className={cn("grid gap-2", className)}
      {...props}
    />
  );
}

export function RadioGroupItem({
  className,
  ...props
}: BaseRadio.Root.Props): React.ReactNode {
  return (
    <BaseRadio.Root
      data-slot="radio-group-item"
      className={cn(
        "aspect-square size-4 shrink-0 rounded-full border border-input outline-none transition-shadow",
        "data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
        className
      )}
      {...props}
    >
      <BaseRadio.Indicator className="flex size-full items-center justify-center">
        <span className="size-2 rounded-full bg-primary-foreground" />
      </BaseRadio.Indicator>
    </BaseRadio.Root>
  );
}
