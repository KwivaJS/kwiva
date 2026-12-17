import { Link } from "@kwivajs/ui";
import { ChevronsUpDown, LayoutDashboard, Settings2 } from "lucide-react";

import { initials, shortId } from "#/ui/lib/format";
import { cn } from "#/ui/lib/utils";
import { Avatar, AvatarFallback } from "./ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { useSidebar } from "./ui/sidebar";

/** Sidebar account block: identity chip plus workspace shortcuts. */
export function UserMenu({ slug, userId }: { slug: string; userId: string }) {
  const { collapsed } = useSidebar();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label="Account menu"
            className={cn(
              "flex w-full items-center gap-2 rounded-md p-1.5 text-left outline-none transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring",
              collapsed && "justify-center"
            )}
          />
        }
      >
        <Avatar className="size-8">
          <AvatarFallback>{initials(userId)}</AvatarFallback>
        </Avatar>
        {collapsed ? null : (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">
                Account
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {shortId(userId)}
              </span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <DropdownMenuLabel>Signed in as {shortId(userId)}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link to={`/w/${slug}`} />}>
          <LayoutDashboard /> Overview
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link to={`/w/${slug}/settings`} />}>
          <Settings2 /> Workspace settings
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
