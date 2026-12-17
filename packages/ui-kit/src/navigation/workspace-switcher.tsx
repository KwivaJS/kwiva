// Reference application/workspace switcher in the sidebar header.

import { useState, type ReactNode } from "react";

import { Icon } from "../icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../primitives/shadcn/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "./sidebar";

export interface Workspace {
  readonly name: string;
  readonly plan: string;
  readonly icon?: string;
}

export function WorkspaceSwitcher({
  workspaces,
  onCreate,
  onManage,
}: {
  readonly workspaces: readonly Workspace[];
  readonly onCreate?: () => void;
  readonly onManage?: () => void;
}): ReactNode {
  const [active, setActive] = useState(workspaces[0]);
  if (active === undefined) return null;
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                className="data-open:bg-sidebar-accent"
              />
            }
          >
            <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
              <Icon name={active.icon ?? "target"} />
            </div>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{active.name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {active.plan}
              </span>
            </div>
            <Icon name="chevron-up-down" className="ml-auto" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-56 p-2"
            align="start"
            side="right"
            sideOffset={4}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel>Applications</DropdownMenuLabel>
              {workspaces.map((workspace) => (
                <DropdownMenuItem
                  key={workspace.name}
                  className="gap-2"
                  onClick={() => setActive(workspace)}
                >
                  <Icon
                    name={workspace.icon ?? "target"}
                    className="text-muted-foreground"
                  />
                  <span className="flex-1 truncate">{workspace.name}</span>
                  {active.name === workspace.name && <Icon name="check" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem className="gap-2" onClick={onCreate}>
                <Icon name="plus" />
                <span>Create application</span>
              </DropdownMenuItem>
              <DropdownMenuItem className="gap-2" onClick={onManage}>
                <Icon name="gear" />
                <span>Manage applications</span>
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
