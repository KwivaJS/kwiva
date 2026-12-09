import { ClientProvider } from "@kwiva/client";
import type { ClientProviderProps } from "@kwiva/client";
import type { LayoutProps, PageHead } from "@kwiva/ui";

import { Nav } from "../components/nav";

export const SITE_ORIGIN = "https://helpdesk.example.com";
export const SITE_DESCRIPTION =
  "A Kwiva reference help desk: tickets, workspaces and team activity.";

export interface PageHeadInput {
  readonly title: string;
  /** Pathname used for the canonical link (defaults to the site root). */
  readonly path?: string;
  readonly description?: string;
  readonly robots?: string;
  readonly jsonLd?: unknown;
}

/**
 * Shared head recipe. Pages derive their own head from loaded wire props via
 * `head: (props) => pageHead({ ... })`; the renderer applies it on first paint
 * and `applyHead` applies the same fields on every soft visit.
 */
export function pageHead({
  title,
  path = "/",
  description = SITE_DESCRIPTION,
  robots = "index, follow",
  jsonLd,
}: PageHeadInput): PageHead {
  const fullTitle = `${title} · Help Desk`;
  return {
    title: fullTitle,
    meta: [
      { name: "description", content: description },
      { property: "og:title", content: fullTitle },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
    ],
    canonical: `${SITE_ORIGIN}${path}`,
    robots,
    ...(jsonLd === undefined ? {} : { jsonLd }),
  };
}

// RootLayout — wraps every page. The document shell comes from the renderer;
// this layout supplies the app chrome and the shared typed-client provider so
// page components may use `@kwiva/client` hooks on both sides of the wire.
export default function RootLayout({
  children,
  session,
  url,
  queryClient,
  queryState,
}: LayoutProps) {
  return (
    <ClientProvider
      client={queryClient as ClientProviderProps["client"]}
      dehydratedState={queryState as ClientProviderProps["dehydratedState"]}
    >
      <div className="shell">
        <header className="shell__header">
          <h1 className="shell__brand">Help Desk</h1>
          <Nav session={session} url={url} />
        </header>
        <main className="shell__main">{children}</main>
        <footer className="shell__footer">
          <small>
            helpdesk-app — SSR, soft navigation and the typed client
          </small>
        </footer>
      </div>
    </ClientProvider>
  );
}
