// Grouped, collapsible primary navigation matching the reference behavior:
// parent active on a section prefix, child active on an exact path.

import { useState, type ReactElement, type ReactNode } from "react";

import { Icon } from "../icons";
import { cn } from "../utils";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../primitives/shadcn/collapsible";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "./sidebar";

export interface NavSubItem {
  readonly title: string;
  readonly url: string;
  readonly icon?: string;
}

export interface NavItem {
  readonly title: string;
  readonly url: string;
  readonly icon?: string;
  readonly items?: readonly NavSubItem[];
}

export interface NavGroup {
  readonly label: string;
  readonly items: readonly NavItem[];
}

export type LinkRenderer = (props: {
  href: string;
  className?: string;
  children: ReactNode;
}) => ReactNode;

const defaultLink: LinkRenderer = ({ href, className, children }) => (
  <a href={href} className={className}>
    {children}
  </a>
);

const itemClasses = cn(
  "border border-transparent bg-transparent shadow-none text-muted-foreground transition-all duration-150",
  "hover:border-border hover:bg-white hover:text-foreground hover:shadow-sm dark:hover:bg-muted",
  "data-[active=true]:border-border data-[active=true]:bg-white data-[active=true]:font-medium data-[active=true]:text-foreground data-[active=true]:shadow-sm dark:data-[active=true]:bg-muted"
);

function isSectionActive(pathname: string, url: string): boolean {
  return pathname === url || pathname.startsWith(`${url}/`);
}

export function NavMain({
  groups,
  pathname,
  linkComponent = defaultLink,
}: {
  readonly groups: readonly NavGroup[];
  readonly pathname: string;
  readonly linkComponent?: LinkRenderer;
}): ReactNode {
  return (
    <>
      {groups.map((group) => (
        <SidebarGroup key={group.label}>
          <SidebarGroupLabel className="text-muted-foreground">
            {group.label}
          </SidebarGroupLabel>
          <SidebarMenu>
            {group.items.map((item) => (
              <NavEntry
                key={item.title}
                item={item}
                pathname={pathname}
                linkComponent={linkComponent}
              />
            ))}
          </SidebarMenu>
        </SidebarGroup>
      ))}
    </>
  );
}

function NavLeaf({
  item,
  active,
  linkComponent,
}: {
  readonly item: NavItem;
  readonly active: boolean;
  readonly linkComponent: LinkRenderer;
}): ReactNode {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        className={itemClasses}
        render={
          linkComponent({
            href: item.url,
            className: "flex flex-1 items-center gap-2",
            children: (
              <>
                {item.icon !== undefined && <Icon name={item.icon} />}
                <span>{item.title}</span>
              </>
            ),
          }) as ReactElement<Record<string, unknown>>
        }
      />
    </SidebarMenuItem>
  );
}

function NavEntry({
  item,
  pathname,
  linkComponent,
}: {
  readonly item: NavItem;
  readonly pathname: string;
  readonly linkComponent: LinkRenderer;
}): ReactNode {
  const hasChildren = (item.items?.length ?? 0) > 0;
  const active = isSectionActive(pathname, item.url);
  const [open, setOpen] = useState(active);

  if (!hasChildren) {
    return (
      <NavLeaf item={item} active={active} linkComponent={linkComponent} />
    );
  }

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="group/collapsible"
    >
      <SidebarMenuItem>
        <CollapsibleTrigger
          render={
            <SidebarMenuButton isActive={active} className={itemClasses}>
              {item.icon !== undefined && <Icon name={item.icon} />}
              <span>{item.title}</span>
              <Icon
                name="chevron-right"
                className={cn(
                  "ml-auto transition-transform duration-200",
                  open && "rotate-90"
                )}
              />
            </SidebarMenuButton>
          }
        />
        <CollapsibleContent>
          <SidebarMenuSub>
            {item.items?.map((sub) => (
              <SidebarMenuSubItem key={sub.title}>
                <SidebarMenuSubButton
                  isActive={pathname === sub.url}
                  className={itemClasses}
                  render={
                    linkComponent({
                      href: sub.url,
                      className: "flex flex-1 items-center gap-2",
                      children: <span>{sub.title}</span>,
                    }) as ReactElement<Record<string, unknown>>
                  }
                />
              </SidebarMenuSubItem>
            ))}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}
