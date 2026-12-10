// Sidebar shell: desktop rail (collapsible) + mobile drawer on Base UI Dialog.
import * as React from "react";
import { PanelLeft } from "lucide-react";

import { cn } from "#/ui/lib/utils";
import { Button } from "./button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "./sheet";

interface SidebarState {
  /** Mobile drawer open. */
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Desktop icon rail collapsed. */
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
}

const SidebarContext = React.createContext<SidebarState | null>(null);
const STORAGE_KEY = "helpdesk.sidebar";

export function useSidebar(): SidebarState {
  const value = React.useContext(SidebarContext);
  if (value === null) {
    throw new Error("useSidebar must be used inside <SidebarProvider>");
  }
  return value;
}

export function SidebarProvider({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);
  const mounted = React.useRef(false);

  React.useEffect(() => {
    if (window.localStorage.getItem(STORAGE_KEY) === "collapsed") {
      setCollapsed(true);
    }
  }, []);

  React.useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    window.localStorage.setItem(
      STORAGE_KEY,
      collapsed ? "collapsed" : "expanded"
    );
  }, [collapsed]);

  const value = React.useMemo<SidebarState>(
    () => ({ open, setOpen, collapsed, setCollapsed }),
    [open, collapsed]
  );

  return (
    <SidebarContext.Provider value={value}>
      <div
        data-slot="sidebar-wrapper"
        className={cn("flex h-svh w-full overflow-hidden", className)}
      >
        {children}
      </div>
    </SidebarContext.Provider>
  );
}

export function Sidebar({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { open, setOpen, collapsed } = useSidebar();
  return (
    <>
      <aside
        data-slot="sidebar"
        data-collapsed={collapsed ? "true" : "false"}
        className={cn(
          "hidden h-full shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground transition-[width] duration-200 ease-out md:flex",
          collapsed ? "w-16" : "w-64",
          className
        )}
      >
        {children}
      </aside>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 p-0 md:hidden">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">
            Workspace navigation and account
          </SheetDescription>
          <SidebarContext.Provider
            value={{ open, setOpen, collapsed: false, setCollapsed: () => {} }}
          >
            <div className="flex h-full flex-col">{children}</div>
          </SidebarContext.Provider>
        </SheetContent>
      </Sheet>
    </>
  );
}

export function SidebarInset({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="sidebar-inset"
      className={cn(
        "flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-background",
        className
      )}
    >
      {children}
    </div>
  );
}

export function SidebarTrigger({ className }: { className?: string }) {
  const { setOpen, collapsed, setCollapsed } = useSidebar();
  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        className={cn("md:hidden", className)}
        onClick={() => setOpen(true)}
        aria-label="Open navigation"
      >
        <PanelLeft />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className={cn("hidden md:inline-flex", className)}
        onClick={() => setCollapsed(!collapsed)}
        aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
      >
        <PanelLeft />
      </Button>
    </>
  );
}

export function SidebarHeader({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="sidebar-header"
      className={cn("flex flex-col gap-2 p-3", className)}
    >
      {children}
    </div>
  );
}

export function SidebarContent({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="sidebar-content"
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3",
        className
      )}
    >
      {children}
    </div>
  );
}

export function SidebarFooter({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="sidebar-footer"
      className={cn("flex flex-col gap-2 border-t p-3", className)}
    >
      {children}
    </div>
  );
}
