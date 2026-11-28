import type { Session } from "@kwiva/core";
import { Link } from "@kwiva/ui";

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
  return (
    <nav className="nav" aria-label="Primary">
      <Link to="/" aria-current={current("/") ? "page" : undefined}>
        Help desk
      </Link>
      {session === null ? (
        <Link to="/login" aria-current={current("/login") ? "page" : undefined}>
          Sign in
        </Link>
      ) : (
        <Link
          to="/register"
          aria-current={current("/register") ? "page" : undefined}
        >
          New workspace
        </Link>
      )}
    </nav>
  );
}
