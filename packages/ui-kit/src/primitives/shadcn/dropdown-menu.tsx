import type { ReactNode } from "react";
// Reference dropdown menu over Base UI Menu.

import type { ComponentProps } from "react";

import { Icon } from "../../icons";
import { cn } from "../../utils";
import { BaseMenu } from "../base-ui";

export const DropdownMenu = BaseMenu.Root;
export const DropdownMenuTrigger = BaseMenu.Trigger;
export const DropdownMenuGroup = BaseMenu.Group;
export const DropdownMenuSub = BaseMenu.SubmenuRoot;
export const DropdownMenuSubTrigger = BaseMenu.SubmenuTrigger;

export interface DropdownMenuContentProps extends BaseMenu.Popup.Props {
  readonly className?: string;
  readonly align?: BaseMenu.Positioner.Props["align"];
  readonly side?: BaseMenu.Positioner.Props["side"];
  readonly sideOffset?: number;
}

export function DropdownMenuContent({
  className,
  sideOffset = 4,
  align = "start",
  side,
  children,
  ...props
}: DropdownMenuContentProps): ReactNode {
  return (
    <BaseMenu.Portal>
      <BaseMenu.Positioner
        sideOffset={sideOffset}
        align={align}
        side={side}
        className="z-50 outline-none"
      >
        <BaseMenu.Popup
          data-slot="dropdown-menu-content"
          className={cn(
            "z-50 max-h-(--available-height) min-w-[8rem] origin-(--transform-origin) overflow-y-auto overflow-x-hidden rounded-xl border bg-popover p-2 text-popover-foreground shadow-md",
            "data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
            className
          )}
          {...props}
        >
          {children}
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  );
}

export function DropdownMenuItem({
  className,
  variant = "default",
  ...props
}: BaseMenu.Item.Props & {
  readonly variant?: "default" | "destructive";
}): ReactNode {
  return (
    <BaseMenu.Item
      data-slot="dropdown-menu-item"
      data-variant={variant}
      className={cn(
        "relative flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-hidden select-none",
        "data-highlighted:bg-muted data-highlighted:text-foreground data-disabled:pointer-events-none data-disabled:opacity-50",
        variant === "destructive" &&
          "text-destructive data-highlighted:bg-destructive/10",
        "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    />
  );
}

export function DropdownMenuCheckboxItem({
  className,
  children,
  ...props
}: BaseMenu.CheckboxItem.Props): ReactNode {
  return (
    <BaseMenu.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      className={cn(
        "relative flex cursor-default items-center gap-2 rounded-md py-1.5 pr-8 pl-2 text-sm outline-hidden select-none data-highlighted:bg-muted",
        className
      )}
      {...props}
    >
      {children}
      <BaseMenu.CheckboxItemIndicator className="absolute right-2">
        <Icon name="check" />
      </BaseMenu.CheckboxItemIndicator>
    </BaseMenu.CheckboxItem>
  );
}

export function DropdownMenuLabel({
  className,
  ...props
}: BaseMenu.GroupLabel.Props): ReactNode {
  return (
    <BaseMenu.GroupLabel
      data-slot="dropdown-menu-label"
      className={cn(
        "px-2 py-1.5 text-xs font-medium text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

export function DropdownMenuSeparator({
  className,
  ...props
}: BaseMenu.Separator.Props): ReactNode {
  return (
    <BaseMenu.Separator
      data-slot="dropdown-menu-separator"
      className={cn("-mx-2 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

export function DropdownMenuShortcut({
  className,
  ...props
}: ComponentProps<"span">): ReactNode {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn(
        "ml-auto text-xs tracking-widest text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}
