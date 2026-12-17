import type { ReactNode } from "react";
// Reference tooltip over Base UI.

import { cn } from "../../utils";
import { BaseTooltip } from "../base-ui";

export const TooltipProvider = BaseTooltip.Provider;
export const Tooltip = BaseTooltip.Root;
export const TooltipTrigger = BaseTooltip.Trigger;

export function TooltipContent({
  className,
  children,
  sideOffset = 4,
  ...props
}: BaseTooltip.Popup.Props & {
  readonly className?: string;
  readonly sideOffset?: number;
}): ReactNode {
  return (
    <BaseTooltip.Portal>
      <BaseTooltip.Positioner sideOffset={sideOffset} className="z-50">
        <BaseTooltip.Popup
          data-slot="tooltip-content"
          className={cn(
            "z-50 w-fit origin-(--transform-origin) rounded-md bg-primary px-2 py-1 text-xs text-balance text-primary-foreground",
            "data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0",
            className
          )}
          {...props}
        >
          {children}
        </BaseTooltip.Popup>
      </BaseTooltip.Positioner>
    </BaseTooltip.Portal>
  );
}
