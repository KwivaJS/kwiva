import type { Session } from "@kwivajs/core";
import { Link } from "@kwivajs/ui";
import {
  Activity,
  Building2,
  LayoutDashboard,
  LifeBuoy,
  Plus,
  Search,
  Settings,
  Ticket,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { cn } from "#/ui/lib/utils";
import { buttonVariants } from "./ui/button";
import {
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  useSidebar,
} from "./ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import { UserMenu } from "./user-menu";

/** Exact for the workspace root, prefix for everything below it. */
function isActive(url: string, href: string, exact: boolean): boolean {
  const path = url.split("?")[0] ?? url;
  return exact ? path === href : path === href || path.startsWith(`${href}/`);
}

function NavItem({
  to,
  label,
  icon: Icon,
  url,
  exact = false,
}: {
  to: string;
  label: string;
  icon: LucideIcon;
  url: string;
  exact?: boolean;
}) {
  const { collapsed } = useSidebar();
  const active = isActive(url, to, exact);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            to={to}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-md px-2.5 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              collapsed && "justify-center px-0"
            )}
          />
        }
      >
        <Icon className="size-4 shrink-0" />
        {collapsed ? null : <span className="truncate">{label}</span>}
      </TooltipTrigger>
      {collapsed ? <TooltipContent side="right">{label}</TooltipContent> : null}
    </Tooltip>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  const { collapsed } = useSidebar();
  if (collapsed) return null;
  return (
    <p className="px-2.5 pb-1 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
      {children}
    </p>
  );
}

/** Workspace navigation rail: brand, workspace, sections, quick create, account. */
export function AppSidebar({
  slug,
  url,
  session,
}: {
  slug: string;
  url: string;
  session: Session | null;
}) {
  const { collapsed } = useSidebar();
  const base = `/w/${slug}`;

  return (
    <>
      <SidebarHeader className="gap-3">
        <Link
          to="/"
          className={cn(
            "flex items-center gap-2 rounded-md px-1 py-1 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
            collapsed && "justify-center px-0"
          )}
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <LifeBuoy className="size-4" />
          </span>
          {collapsed ? null : (
            <span className="truncate text-sm font-semibold tracking-tight">
              Help Desk
            </span>
          )}
        </Link>

        <Link
          to={base}
          className={cn(
            "flex items-center gap-2 rounded-md border bg-background px-2 py-1.5 text-xs font-medium outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-sidebar-ring",
            collapsed && "justify-center px-0 py-2"
          )}
        >
          <Building2 className="size-4 shrink-0 text-muted-foreground" />
          {collapsed ? null : <span className="truncate">#{slug}</span>}
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <div className="space-y-0.5">
          <SectionLabel>Workspace</SectionLabel>
          <NavItem
            to={base}
            label="Overview"
            icon={LayoutDashboard}
            url={url}
            exact
          />
          <NavItem
            to={`${base}/tickets`}
            label="Tickets"
            icon={Ticket}
            url={url}
          />
          <NavItem
            to={`${base}/search`}
            label="Search"
            icon={Search}
            url={url}
          />
          <NavItem
            to={`${base}/activity`}
            label="Activity"
            icon={Activity}
            url={url}
          />
        </div>

        <div className="space-y-0.5">
          <SectionLabel>Manage</SectionLabel>
          <NavItem
            to={`${base}/settings`}
            label="Settings"
            icon={Settings}
            url={url}
          />
        </div>
      </SidebarContent>

      <SidebarFooter>
        <Link
          to={`${base}/tickets/new`}
          className={cn(
            buttonVariants({ size: collapsed ? "icon" : "default" }),
            "w-full"
          )}
          aria-label="New ticket"
        >
          <Plus />
          {collapsed ? null : "New ticket"}
        </Link>
        <UserMenu slug={slug} userId={session?.userId ?? slug} />
      </SidebarFooter>
    </>
  );
}
