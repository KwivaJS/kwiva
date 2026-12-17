// Reference 56px header: trigger, divider, title, right-aligned actions.

import type { ReactNode } from "react";

import { cn } from "../utils";
import { SidebarTrigger } from "./sidebar";

export function Topbar({
  title,
  search,
  notifications,
  create,
  className,
}: {
  readonly title?: string;
  readonly search?: ReactNode;
  readonly notifications?: ReactNode;
  readonly create?: ReactNode;
  readonly className?: string;
}): ReactNode {
  return (
    <header
      className={cn("flex h-14 shrink-0 items-center border-b", className)}
    >
      <div className="flex w-full items-center gap-3 px-4">
        <SidebarTrigger />
        <div className="h-5 w-px bg-border" />
        <div className="flex min-w-0 items-center">
          {title !== undefined && (
            <h1 className="truncate text-sm font-medium">{title}</h1>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {search}
          {notifications}
          {create}
        </div>
      </div>
    </header>
  );
}
