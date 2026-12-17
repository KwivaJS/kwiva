import type { Session } from "@kwivajs/core";
import { Link } from "@kwivajs/ui";

// Nav — the shared shell links. `session` decides the auth affordances; the
// component is plain (no hooks), so it renders identically on the server and
// after hydration.
export function Nav({
  session,
  url,
}: {
  session: Session | null;
  url: string;
}) {
  const current = (href: string) =>
    href === "/" ? url === "/" : url.startsWith(href);
  return (
    <nav className="nav">
      <Link to="/" aria-current={current("/") ? "page" : undefined}>
        Home
      </Link>
      {session === null ? (
        <Link to="/login" aria-current={current("/login") ? "page" : undefined}>
          Sign in
        </Link>
      ) : (
        <Link
          to="/account"
          aria-current={current("/account") ? "page" : undefined}
        >
          Account
        </Link>
      )}
    </nav>
  );
}
