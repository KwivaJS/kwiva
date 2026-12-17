// Reference sidebar footer user menu, including the theme toggle.

import type { ReactNode } from "react";

import { Icon } from "../icons";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "../primitives/shadcn/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../primitives/shadcn/dropdown-menu";
import { ThemeToggle } from "../theme/theme-toggle";
import { initials } from "../utils";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "./sidebar";

export interface UserMenuProps {
  readonly name: string;
  readonly email: string;
  readonly avatar?: string;
  readonly onSignOut?: () => void;
  readonly onSettings?: () => void;
  readonly onNotifications?: () => void;
}

function UserMenuIdentity({
  name,
  email,
  avatar,
}: {
  readonly name: string;
  readonly email: string;
  readonly avatar?: string;
}): ReactNode {
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel className="font-normal">
        <div className="flex items-center gap-2 px-1 py-1.5 text-sm">
          <Avatar>
            {avatar !== undefined && <AvatarImage src={avatar} alt={name} />}
            <AvatarFallback>{initials(name)}</AvatarFallback>
          </Avatar>
          <div className="grid flex-1 text-left text-sm leading-tight">
            <span className="truncate font-medium">{name}</span>
            <span className="truncate text-xs text-muted-foreground">
              {email}
            </span>
          </div>
        </div>
      </DropdownMenuLabel>
    </DropdownMenuGroup>
  );
}

export function UserMenu({
  name,
  email,
  avatar,
  onSignOut,
  onSettings,
  onNotifications,
}: UserMenuProps): ReactNode {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                className="border border-border bg-background hover:bg-muted group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:bg-transparent"
              />
            }
          >
            <Avatar>
              {avatar !== undefined && <AvatarImage src={avatar} alt={name} />}
              <AvatarFallback>{initials(name)}</AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {email}
              </span>
            </div>
            <Icon
              name="chevron-up-down"
              className="ml-auto text-muted-foreground"
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-56 p-2"
            side="right"
            align="end"
            sideOffset={4}
          >
            <UserMenuIdentity name={name} email={email} avatar={avatar} />
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <ThemeToggle />
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={onSettings} className="gap-2">
                <Icon name="gear" />
                Settings
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onNotifications} className="gap-2">
                <Icon name="bell" />
                Notifications
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              className="gap-2"
              onClick={onSignOut}
            >
              <Icon name="sign-out" />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
