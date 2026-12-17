import type { ReactNode } from "react";
// Reference tabs over Base UI.

import type { ComponentProps } from "react";

import { cn } from "../../utils";
import { BaseTabs } from "../base-ui";

export const Tabs = BaseTabs.Root;

export function TabsList({
  className,
  ...props
}: BaseTabs.List.Props): ReactNode {
  return (
    <BaseTabs.List
      data-slot="tabs-list"
      className={cn(
        "inline-flex h-8 w-fit items-center justify-center rounded-lg bg-muted p-0.5 text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  ...props
}: BaseTabs.Tab.Props): ReactNode {
  return (
    <BaseTabs.Tab
      data-slot="tabs-trigger"
      className={cn(
        "inline-flex h-full flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2.5 py-1 text-sm font-medium whitespace-nowrap transition-[color,box-shadow]",
        "data-active:bg-background data-active:text-foreground data-active:shadow-sm",
        "focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 disabled:pointer-events-none disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}

export function TabsContent({
  className,
  ...props
}: BaseTabs.Panel.Props): ReactNode {
  return (
    <BaseTabs.Panel
      data-slot="tabs-content"
      className={cn("flex-1 outline-none", className)}
      {...props}
    />
  );
}
