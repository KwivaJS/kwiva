import { Link } from "@kwivajs/ui";
import { ChevronRight, Search } from "lucide-react";

import { Input } from "./ui/input";
import { SidebarTrigger } from "./ui/sidebar";
import { ThemeToggle } from "./theme-toggle";

const LABELS: Record<string, string> = {
  tickets: "Tickets",
  search: "Search",
  activity: "Activity",
  settings: "Settings",
};

/** Breadcrumb label for the current `/w/:slug/**` path. */
function sectionLabel(slug: string, url: string): string {
  const path = url.split("?")[0] ?? url;
  const base = `/w/${slug}`;
  const rest = path.startsWith(base) ? path.slice(base.length) : "";
  const segments = rest.split("/").filter((segment) => segment !== "");
  const first = segments[0];
  if (first === undefined) return "Overview";
  if (first === "tickets") {
    if (segments[1] === undefined) return "Tickets";
    return segments[1] === "new" ? "New ticket" : "Ticket detail";
  }
  return LABELS[first] ?? first.charAt(0).toUpperCase() + first.slice(1);
}

/** Workspace top bar: sidebar trigger, breadcrumb, quick search, theme. */
export function AppHeader({ slug, url }: { slug: string; url: string }) {
  const base = `/w/${slug}`;
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b px-3 md:px-4">
      <SidebarTrigger />
      <div className="hidden h-5 w-px bg-border sm:block" />
      <nav
        aria-label="Breadcrumb"
        className="hidden min-w-0 items-center gap-1.5 text-sm text-muted-foreground sm:flex"
      >
        <Link
          to={base}
          className="truncate transition-colors hover:text-foreground"
        >
          Workspace
        </Link>
        <ChevronRight className="size-3.5 shrink-0" />
        <span className="truncate font-medium text-foreground">
          {sectionLabel(slug, url)}
        </span>
      </nav>

      <div className="ml-auto flex items-center gap-1.5">
        <form
          action={`${base}/search`}
          method="get"
          className="relative hidden sm:block"
        >
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            name="q"
            placeholder="Search tickets…"
            aria-label="Search tickets"
            className="h-8 w-48 pl-8 lg:w-64"
          />
        </form>
        <ThemeToggle />
      </div>
    </header>
  );
}
