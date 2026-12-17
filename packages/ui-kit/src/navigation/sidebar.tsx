// Inset, collapsible sidebar matching the reference dimensions and states.

import {
  cloneElement,
  type ComponentProps,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react";

import { Icon } from "../icons";
import { cn } from "../utils";
import { Button } from "../primitives/shadcn/button";
import { Sheet, SheetContent } from "../primitives/shadcn/sheet";
import { SIDEBAR_COOKIE, SidebarProvider, useSidebar } from "./sidebar-context";

export { SIDEBAR_COOKIE, SidebarProvider, useSidebar };

export interface SidebarProps extends ComponentProps<"aside"> {
  readonly variant?: "sidebar" | "floating" | "inset";
  readonly collapsible?: "offcanvas" | "icon" | "none";
  readonly side?: "left" | "right";
}

export function Sidebar({
  className,
  children,
  variant = "inset",
  collapsible = "icon",
  side = "left",
  ...props
}: SidebarProps): ReactNode {
  const { open, mobileOpen, isMobile, setMobileOpen } = useSidebar();
  const state = open ? "expanded" : "collapsed";
  const inner = (
    <div
      data-sidebar="sidebar"
      data-slot="sidebar-inner"
      className="flex size-full flex-col bg-sidebar text-sidebar-foreground"
    >
      {children}
    </div>
  );

  const widthVars = {
    "--sidebar-width": "16rem",
    "--sidebar-width-icon": "3rem",
    "--sidebar-width-mobile": "18rem",
  } as CSSProperties;

  if (isMobile) {
    return (
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          className="w-(--sidebar-width-mobile) bg-sidebar p-0"
          showCloseButton={false}
          style={widthVars}
        >
          {inner}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <aside
      data-slot="sidebar"
      data-state={state}
      data-collapsible={state === "collapsed" ? collapsible : ""}
      data-variant={variant}
      data-side={side}
      className={cn(
        "peer group/sidebar-wrapper hidden lg:flex",
        "w-(--sidebar-width) transition-[width] duration-200 ease-linear",
        "data-[collapsible=icon]:w-(--sidebar-width-icon)",
        variant === "inset" &&
          "p-2 data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4))+2px)]",
        className
      )}
      style={widthVars}
      {...props}
    >
      {inner}
    </aside>
  );
}

export function SidebarInset({
  className,
  ...props
}: ComponentProps<"main">): ReactNode {
  return (
    <main
      data-slot="sidebar-inset"
      className={cn(
        "relative flex w-full flex-1 flex-col overflow-hidden bg-background",
        "peer-data-[variant=inset]:m-2 peer-data-[variant=inset]:ml-0 peer-data-[variant=inset]:rounded-xl peer-data-[variant=inset]:shadow-sm",
        className
      )}
      {...props}
    />
  );
}

export function SidebarTrigger({
  className,
  ...props
}: ComponentProps<typeof Button>): ReactNode {
  const { toggle } = useSidebar();
  return (
    <Button
      data-slot="sidebar-trigger"
      variant="ghost"
      size="icon-sm"
      className={cn("size-8 shrink-0", className)}
      onClick={toggle}
      aria-label="Toggle sidebar"
      {...props}
    >
      <Icon name="sidebar" />
    </Button>
  );
}

export function SidebarRail({
  className,
  ...props
}: ComponentProps<"button">): ReactNode {
  const { toggle } = useSidebar();
  return (
    <button
      type="button"
      aria-label="Toggle sidebar"
      tabIndex={-1}
      onClick={toggle}
      className={cn("absolute inset-y-0 z-20 hidden w-4 sm:flex", className)}
      {...props}
    />
  );
}

export function SidebarHeader({
  className,
  ...props
}: ComponentProps<"div">): ReactNode {
  return (
    <div
      data-slot="sidebar-header"
      className={cn("flex flex-col gap-2 p-2", className)}
      {...props}
    />
  );
}

export function SidebarContent({
  className,
  ...props
}: ComponentProps<"div">): ReactNode {
  return (
    <div
      data-slot="sidebar-content"
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-2 overflow-auto group-data-[collapsible=icon]:overflow-hidden",
        className
      )}
      {...props}
    />
  );
}

export function SidebarFooter({
  className,
  ...props
}: ComponentProps<"div">): ReactNode {
  return (
    <div
      data-slot="sidebar-footer"
      className={cn("flex flex-col gap-2 p-2", className)}
      {...props}
    />
  );
}

export function SidebarGroup({
  className,
  ...props
}: ComponentProps<"div">): ReactNode {
  return (
    <div
      data-slot="sidebar-group"
      className={cn("relative flex w-full min-w-0 flex-col p-2", className)}
      {...props}
    />
  );
}

export function SidebarGroupLabel({
  className,
  ...props
}: ComponentProps<"div">): ReactNode {
  return (
    <div
      data-slot="sidebar-group-label"
      className={cn(
        "flex h-8 shrink-0 items-center rounded-md px-2 text-xs font-medium text-sidebar-foreground/70 group-data-[collapsible=icon]:hidden",
        className
      )}
      {...props}
    />
  );
}

export function SidebarMenu({
  className,
  ...props
}: ComponentProps<"ul">): ReactNode {
  return (
    <ul
      data-slot="sidebar-menu"
      className={cn("flex w-full min-w-0 flex-col gap-0.5", className)}
      {...props}
    />
  );
}

export function SidebarMenuItem({
  className,
  ...props
}: ComponentProps<"li">): ReactNode {
  return (
    <li
      data-slot="sidebar-menu-item"
      className={cn("group/menu-item relative", className)}
      {...props}
    />
  );
}

export function SidebarMenuButton({
  className,
  isActive = false,
  size = "default",
  children,
  render,
  ...props
}: Omit<ComponentProps<"button">, "children"> & {
  readonly isActive?: boolean;
  readonly size?: "default" | "sm" | "lg";
  readonly children?: ReactNode;
  readonly render?: ReactElement<Record<string, unknown>>;
}): ReactNode {
  const classes = cn(
    "flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm outline-hidden transition-all",
    "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
    "data-[active=true]:bg-sidebar-accent data-[active=true]:font-medium data-[active=true]:text-sidebar-accent-foreground",
    "focus-visible:ring-2 focus-visible:ring-sidebar-ring disabled:pointer-events-none disabled:opacity-50",
    "group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0",
    size === "lg" && "h-12",
    size === "sm" && "h-7 text-xs",
    "[&>svg]:size-4 [&>svg]:shrink-0",
    className
  );
  if (render !== undefined) {
    return cloneElement(render, {
      className: cn(classes, render.props["className"] as string | undefined),
      "data-active": isActive,
    });
  }
  return (
    <button
      type="button"
      data-slot="sidebar-menu-button"
      data-active={isActive}
      className={classes}
      {...props}
    >
      {children}
    </button>
  );
}

export function SidebarMenuSub({
  className,
  ...props
}: ComponentProps<"ul">): ReactNode {
  return (
    <ul
      data-slot="sidebar-menu-sub"
      className={cn(
        "mx-3.5 flex min-w-0 translate-x-px flex-col gap-0.5 border-l border-sidebar-border px-2.5 py-0.5 group-data-[collapsible=icon]:hidden",
        className
      )}
      {...props}
    />
  );
}

export function SidebarMenuSubItem({
  className,
  ...props
}: ComponentProps<"li">): ReactNode {
  return (
    <li
      data-slot="sidebar-menu-sub-item"
      className={cn("group/menu-sub-item relative", className)}
      {...props}
    />
  );
}

export function SidebarMenuSubButton({
  className,
  isActive = false,
  children,
  render,
  ...props
}: ComponentProps<"button"> & {
  readonly isActive?: boolean;
  readonly render?: ReactElement<Record<string, unknown>>;
}): ReactNode {
  const classes = cn(
    "flex h-7 min-w-0 -translate-x-px items-center gap-2 overflow-hidden rounded-md px-2 text-sidebar-foreground/70 outline-hidden",
    "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
    "data-[active=true]:bg-sidebar-accent data-[active=true]:font-medium data-[active=true]:text-sidebar-accent-foreground",
    "focus-visible:ring-2 focus-visible:ring-sidebar-ring disabled:pointer-events-none disabled:opacity-50",
    "[&>svg]:size-4 [&>svg]:shrink-0",
    className
  );
  if (render !== undefined) {
    return cloneElement(render, {
      className: cn(classes, render.props["className"] as string | undefined),
      "data-active": isActive,
    });
  }
  return (
    <button
      type="button"
      data-slot="sidebar-menu-sub-button"
      data-active={isActive}
      className={classes}
      {...props}
    >
      {children}
    </button>
  );
}
