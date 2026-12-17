// Framework-owned Panel shell. Apps render it from a thin generated layout;
// they never re-author the reference anatomy. Config drives the slots.

import type { ReactNode } from "react";

import {
  AppShell,
  HeaderCreate,
  HeaderNotifications,
  HeaderSearch,
  NavMain,
  ScrollArea,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  ThemeProvider,
  ThemeToggle,
  Topbar,
  UserMenu,
  WorkspaceSwitcher,
  type Density,
  type ThemeMode,
} from "@kwivajs/ui-kit";

export interface PanelNavItem {
  readonly label: string;
  readonly href: string;
  readonly icon?: string;
  readonly group?: string;
  readonly ability?: string;
  readonly children?: readonly PanelNavItem[];
}

export interface PanelBrand {
  readonly title: string;
  readonly logo?: string | null;
  readonly mark?: string | null;
}

export interface PanelThemeDefaults {
  readonly default: ThemeMode;
  readonly density: Density;
  readonly allowSwitch?: boolean;
  readonly highContrast?: boolean;
}

export interface PanelLayoutDefaults {
  readonly shell: "inset" | "floating" | "sidebar";
  readonly collapsible: "icon" | "offcanvas" | "none";
  readonly side: "left" | "right";
}

export interface PanelHeaderSlots {
  readonly search?: boolean;
  readonly notifications?: boolean;
  readonly create?: boolean;
  readonly themeToggle?: boolean;
  readonly userMenu?: boolean;
  readonly breadcrumbs?: boolean;
}

export interface PanelLayoutProps {
  readonly children: ReactNode;
  readonly session?: unknown;
  readonly url: string;
  readonly nav: readonly PanelNavItem[];
  readonly brand: PanelBrand;
  readonly theme?: PanelThemeDefaults;
  readonly header?: PanelHeaderSlots;
  readonly layout?: PanelLayoutDefaults;
}

interface NavGroup {
  label: string;
  items: Array<{ title: string; url: string; icon?: string }>;
}

function groupsOf(nav: readonly PanelNavItem[]): NavGroup[] {
  const map = new Map<string, NavGroup>();
  for (const entry of nav) {
    const key = entry.group ?? "General";
    const group = map.get(key) ?? { label: key, items: [] };
    group.items.push({
      title: entry.label,
      url: entry.href,
      ...(entry.icon !== undefined ? { icon: entry.icon } : {}),
    });
    map.set(key, group);
  }
  return [...map.values()];
}

function titleOf(url: string): string {
  const last = url.split("/").filter(Boolean).at(-1) ?? "Dashboard";
  return last.replace(/-/g, " ").replace(/^\w/, (char) => char.toUpperCase());
}

function sessionValue(session: unknown, key: string): string | undefined {
  if (session === null || typeof session !== "object") return undefined;
  const value = (session as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

function searchSlot(enabled: boolean): ReactNode {
  return enabled ? <HeaderSearch /> : null;
}

function notificationSlot(enabled: boolean): ReactNode {
  return enabled ? <HeaderNotifications items={[]} /> : null;
}

function createSlot(enabled: boolean): ReactNode {
  return enabled ? <HeaderCreate items={[]} /> : null;
}

function footerOf(
  name: string,
  email: string,
  themeToggle: boolean
): ReactNode {
  return (
    <SidebarFooter>
      {themeToggle && <ThemeToggle />}
      <UserMenu name={name} email={email} />
    </SidebarFooter>
  );
}

export function PanelLayout({
  children,
  session,
  url,
  nav,
  brand,
  theme,
  header = {},
  layout,
}: PanelLayoutProps): ReactNode {
  const name = sessionValue(session, "name") ?? "User";
  const email = sessionValue(session, "email") ?? "";
  return (
    <ThemeProvider
      defaultTheme={theme?.default ?? "system"}
      defaultDensity={theme?.density ?? "comfortable"}
    >
      <AppShell
        sidebar={
          <Sidebar
            variant={layout?.shell ?? "inset"}
            collapsible={layout?.collapsible ?? "icon"}
            side={layout?.side ?? "left"}
          >
            <SidebarHeader>
              <WorkspaceSwitcher
                workspaces={[
                  { name: brand.title, plan: "Panel", icon: "target" },
                ]}
              />
            </SidebarHeader>
            <SidebarContent>
              <ScrollArea className="h-full">
                <NavMain groups={groupsOf(nav)} pathname={url} />
              </ScrollArea>
            </SidebarContent>
            {footerOf(name, email, header.themeToggle === true)}
          </Sidebar>
        }
      >
        <Topbar
          title={titleOf(url)}
          search={searchSlot(header.search !== false)}
          notifications={notificationSlot(header.notifications !== false)}
          create={createSlot(header.create !== false)}
        />
        <main id="main" className="min-h-0 flex-1 overflow-y-auto p-4">
          {children}
        </main>
      </AppShell>
    </ThemeProvider>
  );
}
