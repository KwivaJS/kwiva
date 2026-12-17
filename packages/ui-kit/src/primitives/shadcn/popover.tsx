import type { ReactNode } from "react";
// Reference popover over Base UI.

import { cn } from "../../utils";
import { BasePopover } from "../base-ui";

export const Popover = BasePopover.Root;
export const PopoverTrigger = BasePopover.Trigger;
export const PopoverClose = BasePopover.Close;

export function PopoverContent({
  className,
  children,
  align = "center",
  sideOffset = 4,
  ...props
}: BasePopover.Popup.Props & {
  readonly className?: string;
  readonly align?: "start" | "center" | "end";
  readonly sideOffset?: number;
}): ReactNode {
  return (
    <BasePopover.Portal>
      <BasePopover.Positioner
        align={align}
        sideOffset={sideOffset}
        className="z-50 outline-none"
      >
        <BasePopover.Popup
          data-slot="popover-content"
          className={cn(
            "z-50 w-72 origin-(--transform-origin) rounded-xl border bg-popover p-4 text-popover-foreground shadow-md outline-hidden",
            "data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
            className
          )}
          {...props}
        >
          {children}
        </BasePopover.Popup>
      </BasePopover.Positioner>
    </BasePopover.Portal>
  );
}
