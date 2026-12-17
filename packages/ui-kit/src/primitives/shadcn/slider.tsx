// Reference slider over Base UI.

import { cn } from "../../utils";
import { BaseSlider } from "../base-ui";

export function Slider({
  className,
  ...props
}: BaseSlider.Root.Props): React.ReactNode {
  return (
    <BaseSlider.Root
      data-slot="slider"
      className={cn("relative flex w-full touch-none items-center", className)}
      {...props}
    >
      <BaseSlider.Control className="flex w-full items-center">
        <BaseSlider.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-muted">
          <BaseSlider.Indicator className="absolute h-full bg-primary" />
        </BaseSlider.Track>
        <BaseSlider.Thumb className="block size-4 rounded-full border border-primary bg-background shadow-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50" />
      </BaseSlider.Control>
    </BaseSlider.Root>
  );
}
