// Reference authenticated shell: sidebar + inset column, main scrolls.

import type { ReactNode } from "react";

import { SidebarInset, SidebarProvider } from "../navigation/sidebar";

export function AppShell({
  sidebar,
  children,
}: {
  readonly sidebar: ReactNode;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <SidebarProvider>
      <div className="flex min-h-svh w-full overflow-hidden bg-sidebar">
        {sidebar}
        <SidebarInset className="h-svh overflow-hidden">
          {children}
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
