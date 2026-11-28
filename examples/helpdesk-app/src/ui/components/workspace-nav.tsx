import { Link } from "@kwiva/ui";

// WorkspaceNav — the sub-navigation rendered by `layouts/workspace.tsx`.
// `slug` comes from the layout's injected path params, so every link keeps the
// current workspace while using typed soft-navigation via `Link`.
export function WorkspaceNav({ slug, url }: { slug: string; url: string }) {
  const links: ReadonlyArray<{ to: string; label: string }> = [
    { to: `/w/${slug}`, label: "Overview" },
    { to: `/w/${slug}/tickets`, label: "Tickets" },
    { to: `/w/${slug}/search`, label: "Search" },
    { to: `/w/${slug}/activity`, label: "Activity" },
    { to: `/w/${slug}/settings`, label: "Settings" },
  ];
  return (
    <nav className="workspace__nav" aria-label="Workspace">
      {links.map((link) => (
        <Link
          key={link.to}
          to={link.to}
          aria-current={url.startsWith(link.to) ? "page" : undefined}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
