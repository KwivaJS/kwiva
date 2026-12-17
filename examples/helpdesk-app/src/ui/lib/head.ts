// Shared page-head recipe for the helpdesk example.
//
// Pages derive their own head from loaded wire props via
// `head: (props) => pageHead({ ... })`; the renderer applies it on first paint
// and `applyHead` applies the same fields on every soft visit.

import type { PageHead } from "@kwivajs/ui";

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
      { name: "viewport", content: "width=device-width, initial-scale=1" },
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
