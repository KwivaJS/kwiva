// Reference hover card over Base UI PreviewCard.

import { cn } from "../../utils";
import { BasePreviewCard } from "../base-ui";

export const HoverCard = BasePreviewCard.Root;
export const HoverCardTrigger = BasePreviewCard.Trigger;

export function HoverCardContent({
  className,
  children,
  align = "center",
  sideOffset = 4,
  ...props
}: BasePreviewCard.Popup.Props & {
  readonly className?: string;
  readonly align?: "start" | "center" | "end";
  readonly sideOffset?: number;
}): React.ReactNode {
  return (
    <BasePreviewCard.Portal>
      <BasePreviewCard.Positioner
        align={align}
        sideOffset={sideOffset}
        className="z-50"
      >
        <BasePreviewCard.Popup
          data-slot="hover-card-content"
          className={cn(
            "z-50 w-64 rounded-xl border bg-popover p-4 text-popover-foreground shadow-md outline-none",
            className
          )}
          {...props}
        >
          {children}
        </BasePreviewCard.Popup>
      </BasePreviewCard.Positioner>
    </BasePreviewCard.Portal>
  );
}
