// Reference menubar over Base UI.

import { cn } from "../../utils";
import { BaseMenubar } from "../base-ui";

export function Menubar({
  className,
  ...props
}: BaseMenubar.Props): React.ReactNode {
  return (
    <BaseMenubar
      data-slot="menubar"
      className={cn(
        "flex h-8 items-center gap-1 rounded-lg border bg-background p-1",
        className
      )}
      {...props}
    />
  );
}
