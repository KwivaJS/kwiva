import type { Session } from "@kwiva/core";
import { Link } from "@kwiva/ui";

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
      <Link href="/" aria-current={current("/") ? "page" : undefined}>
        Home
      </Link>
      {session === null ? (
        <Link
          href="/login"
          aria-current={current("/login") ? "page" : undefined}
        >
          Sign in
        </Link>
      ) : (
        <Link
          href="/account"
          aria-current={current("/account") ? "page" : undefined}
        >
          Account
        </Link>
      )}
    </nav>
  );
}
