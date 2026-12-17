import type { LayoutProps } from "@kwivajs/ui";

import { AppHeader } from "#/ui/components/app-header";
import { AppSidebar } from "#/ui/components/app-sidebar";
import {
  Sidebar,
  SidebarInset,
  SidebarProvider,
} from "#/ui/components/ui/sidebar";
import { TooltipProvider } from "#/ui/components/ui/tooltip";

// WorkspaceLayout — the implementation of the `/w/**` chrome. Mirroring the
// route requires the file `w.tsx`; this named file is the canonical home of the
// component and `w.tsx` re-exports it for discovery (see layouts/index.ts).
export function WorkspaceLayout({
  children,
  params,
  url,
  session,
}: LayoutProps) {
  const slug = params.slug ?? "";
  return (
    <TooltipProvider>
      <SidebarProvider>
        <Sidebar>
          <AppSidebar slug={slug} url={url} session={session} />
        </Sidebar>
        <SidebarInset>
          <AppHeader slug={slug} url={url} />
          <main className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-6xl space-y-6 p-4 md:p-6">
              {children}
            </div>
          </main>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}

export default WorkspaceLayout;
