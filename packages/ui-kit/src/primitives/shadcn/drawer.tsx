// Reference drawer over Base UI Drawer.

import type { ComponentProps } from "react";

import { cn } from "../../utils";
import { BaseDrawer } from "../base-ui";

export const Drawer = BaseDrawer.Root;
export const DrawerTrigger = BaseDrawer.Trigger;
export const DrawerClose = BaseDrawer.Close;

export function DrawerContent({
  className,
  children,
  ...props
}: BaseDrawer.Popup.Props): React.ReactNode {
  return (
    <BaseDrawer.Portal>
      <BaseDrawer.Backdrop className="fixed inset-0 z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs" />
      <BaseDrawer.Popup
        data-slot="drawer-content"
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 flex h-auto max-h-[85vh] flex-col rounded-t-xl bg-popover p-4 text-sm text-popover-foreground shadow-lg outline-none",
          className
        )}
        {...props}
      >
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-muted" />
        {children}
      </BaseDrawer.Popup>
    </BaseDrawer.Portal>
  );
}

export function DrawerHeader({
  className,
  ...props
}: ComponentProps<"div">): React.ReactNode {
  return (
    <div className={cn("flex flex-col gap-0.5 p-2", className)} {...props} />
  );
}

export function DrawerFooter({
  className,
  ...props
}: ComponentProps<"div">): React.ReactNode {
  return (
    <div
      className={cn("mt-auto flex flex-col gap-2 p-2", className)}
      {...props}
    />
  );
}

export function DrawerTitle({
  className,
  ...props
}: BaseDrawer.Title.Props): React.ReactNode {
  return (
    <BaseDrawer.Title
      className={cn("font-heading text-base font-medium", className)}
      {...props}
    />
  );
}

export function DrawerDescription({
  className,
  ...props
}: BaseDrawer.Description.Props): React.ReactNode {
  return (
    <BaseDrawer.Description
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}
