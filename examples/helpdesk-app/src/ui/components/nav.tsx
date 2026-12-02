import type { Session } from "@kwiva/core";
import { Link } from "@kwiva/ui";

import { cn } from "../lib/utils";

// Nav — root shell links. Plain component (no hooks), so the server-rendered
// markup and the hydrated markup agree on every soft visit.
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
      "rounded-md px-2 py-1 text-sm font-medium text-muted hover:bg-accent-soft hover:text-accent",
      current(href) && "bg-accent-soft text-accent"
    );
  return (
    <nav
      className={cn("nav", "flex flex-wrap items-center gap-3")}
      aria-label="Primary"
    >
      <Link
        to="/"
        className={linkClass("/")}
        aria-current={current("/") ? "page" : undefined}
      >
        Help desk
      </Link>
      {session === null ? (
        <Link
          to="/login"
          className={linkClass("/login")}
          aria-current={current("/login") ? "page" : undefined}
        >
          Sign in
        </Link>
      ) : (
        <Link
          to="/register"
          className={linkClass("/register")}
          aria-current={current("/register") ? "page" : undefined}
        >
          New workspace
        </Link>
      )}
    </nav>
  );
}
