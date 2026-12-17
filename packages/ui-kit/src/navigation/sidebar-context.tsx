// Sidebar state: cookie persistence, mobile sheet, `b` shortcut.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export const SIDEBAR_COOKIE = "sidebar_state";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

export interface SidebarState {
  readonly open: boolean;
  readonly mobileOpen: boolean;
  readonly isMobile: boolean;
  setOpen(open: boolean): void;
  setMobileOpen(open: boolean): void;
  toggle(): void;
}

const SidebarContext = createContext<SidebarState | undefined>(undefined);

function readCookie(): boolean | undefined {
  if (typeof document === "undefined") return undefined;
  const match = new RegExp(`(?:^|; )${SIDEBAR_COOKIE}=([^;]*)`).exec(
    document.cookie
  );
  return match?.[1] === undefined ? undefined : match[1] === "true";
}

function writeCookie(open: boolean): void {
  if (typeof document === "undefined") return;
  document.cookie = `${SIDEBAR_COOKIE}=${String(open)}; path=/; max-age=${String(COOKIE_MAX_AGE)}; samesite=lax`;
}

export function SidebarProvider({
  children,
  defaultOpen = true,
}: {
  readonly children: ReactNode;
  readonly defaultOpen?: boolean;
}): ReactNode {
  const [open, setOpenState] = useState(defaultOpen);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const stored = readCookie();
    if (stored !== undefined) setOpenState(stored);
    const query = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(query.matches);
    sync();
    query.addEventListener("change", sync);
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        setOpenState((value) => {
          writeCookie(!value);
          return !value;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      query.removeEventListener("change", sync);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const setOpen = useCallback((value: boolean) => {
    writeCookie(value);
    setOpenState(value);
  }, []);
  const toggle = useCallback(() => setOpen(!open), [open, setOpen]);

  const value = useMemo<SidebarState>(
    () => ({ open, mobileOpen, isMobile, setOpen, setMobileOpen, toggle }),
    [open, mobileOpen, isMobile, setOpen, toggle]
  );
  return (
    <SidebarContext.Provider value={value}>{children}</SidebarContext.Provider>
  );
}

export function useSidebar(): SidebarState {
  const value = useContext(SidebarContext);
  if (value === undefined)
    throw new Error("useSidebar must be used within SidebarProvider");
  return value;
}
