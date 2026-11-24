// SEO — robots.txt helper (R2b Wave 3).

/** Collapse control characters so one rule cannot inject another line. */
function line(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

export interface RobotsOptions {
  /** User-agent the rules apply to (default `*`). */
  readonly userAgent?: string;
  /** Allowed path prefixes (default: everything not disallowed). */
  readonly allow?: ReadonlyArray<string>;
  /** Disallowed path prefixes. */
  readonly disallow?: ReadonlyArray<string>;
  /** Absolute sitemap URL. */
  readonly sitemap?: string;
}

/** Build a `robots.txt` document. */
export function robotsTxt(options: RobotsOptions = {}): string {
  const lines = [`User-agent: ${line(options.userAgent ?? "*")}`];
  for (const path of options.allow ?? []) {
    lines.push(`Allow: ${line(path)}`);
  }
  for (const path of options.disallow ?? []) {
    lines.push(`Disallow: ${line(path)}`);
  }
  if (options.sitemap !== undefined) {
    lines.push("", `Sitemap: ${line(options.sitemap)}`);
  }
  return `${lines.join("\n")}\n`;
}

/** `robots.txt` response. */
export function robotsResponse(options: RobotsOptions = {}): Response {
  return new Response(robotsTxt(options), {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
