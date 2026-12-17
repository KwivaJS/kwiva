// SEO — sitemap.xml + robots.txt helpers (R2b Wave 3).

import { escapeHtml } from "@kwivajs/core/html";

export interface SitemapEntry {
  readonly path: string;
  readonly lastmod?: string;
  readonly changefreq?:
    "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  readonly priority?: number;
}

export interface SitemapOptions {
  /** Absolute site origin (`https://example.com`). */
  readonly origin: string;
}

function absolute(origin: string, path: string): string {
  const base = origin.endsWith("/") ? origin.slice(0, -1) : origin;
  return path.startsWith("/") ? `${base}${path}` : `${base}/${path}`;
}

/** Build a `sitemap.xml` document from paths or entries. */
export function sitemap(
  entries: ReadonlyArray<string | SitemapEntry>,
  options: SitemapOptions
): string {
  const urls = entries.map((entry) => {
    const value: SitemapEntry =
      typeof entry === "string" ? { path: entry } : entry;
    const parts = [
      `<loc>${escapeHtml(absolute(options.origin, value.path))}</loc>`,
    ];
    if (value.lastmod !== undefined) {
      parts.push(`<lastmod>${escapeHtml(value.lastmod)}</lastmod>`);
    }
    if (value.changefreq !== undefined) {
      parts.push(`<changefreq>${value.changefreq}</changefreq>`);
    }
    if (value.priority !== undefined) {
      const priority = Math.min(1, Math.max(0, value.priority));
      parts.push(`<priority>${priority.toFixed(1)}</priority>`);
    }
    return `  <url>${parts.join("")}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`;
}

/** `sitemap.xml` response. */
export function sitemapResponse(
  entries: ReadonlyArray<string | SitemapEntry>,
  options: SitemapOptions
): Response {
  return new Response(sitemap(entries, options), {
    headers: { "content-type": "application/xml; charset=utf-8" },
  });
}
