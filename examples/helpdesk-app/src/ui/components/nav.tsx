import type { Session } from "@kwivajs/core";
import { Link } from "@kwivajs/ui";

import { cn } from "#/ui/lib/utils";

// Nav — public header links. Plain component (no hooks), so the
// server-rendered markup and the hydrated markup agree on every soft visit.
export function Nav({
  session,
  url,
}: {
  session: Session | null;
  url: string;
}) {
  const current = (href: string): boolean =>
    href === "/" ? url === "/" : url.startsWith(href);
  const linkClass = (href: string): string =>
    cn(
      "rounded-md px-2.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground",
      current(href) && "bg-accent text-accent-foreground"
    );
  return (
    <nav className="flex items-center gap-1" aria-label="Primary">
      {session === null ? (
        <>
          <Link
            to="/login"
            className={linkClass("/login")}
            aria-current={current("/login") ? "page" : undefined}
          >
            Sign in
          </Link>
          <Link to="/register" className={linkClass("/register")}>
            Create account
          </Link>
        </>
      ) : (
        <Link to="/" className={linkClass("/")} aria-current="page">
          Workspaces
        </Link>
      )}
    </nav>
  );
}
