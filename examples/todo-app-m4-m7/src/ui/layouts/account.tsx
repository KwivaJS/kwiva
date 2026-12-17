import type { LayoutProps } from "@kwivajs/ui";

// AccountLayout — scopes `/account/**` (folder convention, ADR-0013 D3). The
// deepest layout match wraps the page first; `root.tsx` composes outward.
export default function AccountLayout({ children, session }: LayoutProps) {
  return (
    <section className="account" data-authenticated={session !== null}>
      {children}
    </section>
  );
}
